import { base64url } from "jose";
export interface Config {
  appOrigin: string;
  issuer: string;
}
export interface Fields {
  displayName?: boolean;
  email?: boolean;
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
export function config(input: Config) {
  const issuer = origin(input.issuer);
  const appOrigin = origin(input.appOrigin);
  return {
    appOrigin,
    audience: `origin:${appOrigin}`,
    issuer,
    redirect: `${appOrigin}/auth/callback`,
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
  const { issuer, redirect } = config(options);
  const params = new URLSearchParams({
    code_challenge: options.challenge,
    code_challenge_method: "S256",
    redirect_uri: redirect,
    scope: [options.displayName ? "name" : "", options.email ? "email" : ""]
      .join(" ")
      .trim(),
    state: options.state,
  });
  return `${issuer}/authorize?${params}`;
}
export function parseCallback(url: URL, state: string) {
  const q = url.searchParams;
  if (
    !state ||
    url.pathname !== "/auth/callback" ||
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
  const { issuer, redirect } = config(options);
  const r = await fetch(`${issuer}/token`, {
    body: new URLSearchParams({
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
  const result = (await r.json()) as { id_token: string };
  if (typeof result.id_token !== "string") {
    throw new Error("Missing identity token");
  }
  return result.id_token;
}
