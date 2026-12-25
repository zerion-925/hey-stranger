import { base64url } from "jose";
export interface Config {
  appOrigin: string;
  callbackPath?: string;
  issuer: string;
}
export interface Fields {
  displayName?: boolean;
}
function origin(value: string) {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    value !== url.origin ||
    (url.protocol !== "https:" && !(local && url.protocol === "http:"))
  ) {
    throw new Error("Expected an exact HTTPS origin or loopback origin");
  }
  return url.origin;
}
function checkedCallback(path = "/auth/callback") {
  if (path !== "/auth/callback" && path !== "/hey-stranger/callback") {
    throw new Error("Use /auth/callback or /hey-stranger/callback");
  }
  return path;
}

const callbackRoute = /^\/(?:auth|hey-stranger)\/callback\/*$/iu;

// A return destination is local app state, never part of the provider redirect.
export function safeReturnTo(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return "/";
  }
  try {
    const base = "https://app.invalid";
    const url = new URL(value, base);
    const path = decodeURIComponent(url.pathname);
    if (
      url.origin !== base ||
      url.pathname.startsWith("//") ||
      path.startsWith("//") ||
      path.includes("\\") ||
      callbackRoute.test(path)
    ) {
      return "/";
    }
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}
export function config(input: Config) {
  const issuer = origin(input.issuer);
  const appOrigin = origin(input.appOrigin);
  const callbackPath = checkedCallback(input.callbackPath);
  return {
    appOrigin,
    audience: `origin:${appOrigin}`,
    callbackPath,
    issuer,
    redirect: `${appOrigin}${callbackPath}`,
  };
}
function random() {
  return base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
}
export async function createPkceBundle() {
  const verifier = random();
  const challenge = base64url.encode(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
    )
  );
  return { challenge, state: random(), verifier };
}
export function createSignInUrl(
  options: Config & Fields & { state: string; challenge: string }
) {
  const { issuer, redirect, audience } = config(options);
  const params = new URLSearchParams({
    client_id: audience,
    code_challenge: options.challenge,
    code_challenge_method: "S256",
    redirect_uri: redirect,
    scope: options.displayName ? "name" : "",
    state: options.state,
  });
  return `${issuer}/authorize?${params}`;
}
export function parseCallback(url: URL, state: string, callbackPath?: string) {
  const q = url.searchParams;
  if (
    !state ||
    url.pathname !== checkedCallback(callbackPath) ||
    q.getAll("state").length !== 1 ||
    q.get("state") !== state
  ) {
    throw new Error("Invalid login state");
  }
  if (q.has("error")) {
    throw new Error("Sign-in denied");
  }
  const code = q.get("code");
  if (!code || q.getAll("code").length !== 1) {
    throw new Error("Missing or ambiguous code");
  }
  return code;
}
export async function exchangeCode(
  options: Config & { code: string; verifier: string }
) {
  const { issuer, redirect, audience } = config(options);
  const r = await fetch(`${issuer}/token`, {
    body: new URLSearchParams({
      client_id: audience,
      code: options.code,
      code_verifier: options.verifier,
      grant_type: "authorization_code",
      redirect_uri: redirect,
    }),
    credentials: "omit",
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) {
    throw new Error("Code exchange failed");
  }
  const result = (await r.json()) as {
    id_token: unknown;
    token_type: unknown;
  } | null;
  if (
    result?.token_type !== "Bearer" ||
    typeof result.id_token !== "string" ||
    !result.id_token
  ) {
    throw new Error("Invalid identity token response");
  }
  return result.id_token;
}

export type VerificationFailure =
  | "expired"
  | "invalid_token"
  | "revoked"
  | "unavailable";

export async function approval(
  issuer: string,
  token: string,
  appOrigin?: string
): Promise<VerificationFailure | "active"> {
  try {
    const headers = new Headers({ Authorization: `Bearer ${token}` });
    if (appOrigin) {
      headers.set("Origin", appOrigin);
    }
    const response = await fetch(`${issuer}/session/check`, {
      cache: "no-store",
      credentials: "omit",
      headers,
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status !== 200 && response.status !== 401) {
      return "unavailable";
    }
    const { status, reason } = await response.json();
    if (response.status === 200 && status === "active") {
      return "active";
    }
    if (response.status === 401 && status === "login_required") {
      return reason === "expired" || reason === "revoked"
        ? reason
        : "invalid_token";
    }
  } catch {
    // A network failure or an unreadable response says nothing about approval.
  }
  return "unavailable";
}
