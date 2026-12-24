import { decodeJwt } from "jose";
import {
  config,
  createPkceBundle,
  createSignInUrl,
  exchangeCode,
  type Fields,
  parseCallback,
  safeReturnTo,
} from "./protocol.js";

// biome-ignore lint/performance/noBarrelFile: Public SDK entry point keeps the shared protocol helpers browser-safe.
export {
  createPkceBundle,
  createSignInUrl,
  exchangeCode,
  type Fields,
  parseCallback,
  safeReturnTo,
} from "./protocol.js";

export interface SignInOptions extends Fields {
  returnTo?: string;
}

export function createStranger(
  issuer: string,
  { callbackPath = "/auth/callback" } = {}
) {
  const appOrigin = location.origin;
  const client = config({ appOrigin, callbackPath, issuer });
  const key = `hey-stranger:${issuer}`;
  const pending = `${key}:pending`;
  const exchanging = `${key}:exchange`;
  const listeners = new Set<() => void>();
  function notify() {
    for (const fn of listeners) {
      fn();
    }
  }
  function signOut() {
    sessionStorage.removeItem(exchanging);
    sessionStorage.removeItem(pending);
    sessionStorage.removeItem(key);
    notify();
  }
  function getIdentity() {
    const token = sessionStorage.getItem(key);
    if (!token) {
      return { identity: null, status: "signed-out" } as const;
    }
    try {
      const claims = decodeJwt(token);
      if (
        claims.iss !== issuer ||
        claims.aud !== client.audience ||
        !claims.sub?.startsWith("human:") ||
        claims.act !== undefined ||
        !claims.exp ||
        claims.exp <= Date.now() / 1000
      ) {
        return { identity: null, status: "expired" } as const;
      }
      return {
        identity: { claims, expiresAt: claims.exp, token, userId: claims.sub },
        status: "active",
      } as const;
    } catch {
      return { identity: null, status: "signed-out" } as const;
    }
  }
  async function signIn({
    displayName = false,
    returnTo = location.pathname + location.search + location.hash,
  }: SignInOptions = {}) {
    sessionStorage.removeItem(exchanging);
    const bundle = await createPkceBundle();
    sessionStorage.setItem(
      pending,
      JSON.stringify({
        ...bundle,
        callbackPath,
        expires: Date.now() + 600_000,
        returnTo: safeReturnTo(returnTo),
      })
    );
    location.assign(createSignInUrl({ displayName, ...client, ...bundle }));
  }
  async function handleCallback({ autoRedirect = true } = {}) {
    const url = new URL(location.href);
    if (url.pathname !== callbackPath) {
      return;
    }
    const saved = sessionStorage.getItem(pending);
    sessionStorage.removeItem(pending);
    history.replaceState(null, "", url.pathname);
    if (!saved) {
      throw new Error("Missing login transaction");
    }
    const transaction = JSON.parse(saved);
    if (transaction.expires <= Date.now()) {
      throw new Error("Expired login transaction");
    }
    if (transaction.callbackPath !== callbackPath) {
      throw new Error("Mismatched callback path");
    }
    const code = parseCallback(url, transaction.state, callbackPath);
    const returnTo = safeReturnTo(transaction.returnTo);
    sessionStorage.setItem(exchanging, transaction.state);
    const token = await exchangeCode({
      ...client,
      code,
      verifier: transaction.verifier,
    });
    if (sessionStorage.getItem(exchanging) !== transaction.state) {
      return;
    }
    sessionStorage.removeItem(exchanging);
    sessionStorage.setItem(key, token);
    if (autoRedirect) {
      location.replace(appOrigin + returnTo);
    }
    notify();
    return returnTo;
  }
  async function checkSession() {
    const { identity } = getIdentity();
    if (!identity) {
      return false;
    }
    const result = await fetch(`${issuer}/session/check`, {
      credentials: "omit",
      headers: { Authorization: `Bearer ${identity.token}` },
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (
      result.status === 401 &&
      getIdentity().identity?.token === identity.token
    ) {
      signOut();
    }
    return result.ok && (await result.json()).status === "active";
  }
  function subscribe(fn: () => void) {
    listeners.add(fn);
    const timer = setInterval(() => {
      if (getIdentity().status === "expired") {
        fn();
      }
    }, 1000);
    return () => {
      listeners.delete(fn);
      clearInterval(timer);
    };
  }
  return {
    checkSession,
    getIdentity,
    handleCallback,
    signIn,
    signOut,
    subscribe,
  };
}
