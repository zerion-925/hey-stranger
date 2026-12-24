import { decodeJwt } from "jose";
import {
  approval,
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

type Check = Awaited<ReturnType<typeof approval>> | "signed-out";
type Callback = Promise<string | undefined>;

function tabState() {
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function schedule(expiry?: number) {
    clearTimeout(timer);
    if (expiry && listeners.size > 0) {
      timer = setTimeout(
        () => notify(),
        Math.min(2_147_483_647, Math.max(0, expiry * 1000 - Date.now()))
      );
    }
  }
  function notify(expiry?: number) {
    schedule(expiry);
    for (const listener of listeners) {
      listener();
    }
  }
  return {
    callback: undefined as
      | { path: string; href: string; promise: Callback }
      | undefined,
    checking: undefined as
      | { token: string; promise: Promise<Check> }
      | undefined,
    lastCheck: null as Check | null,
    listeners,
    notify,
    revision: 0,
    schedule,
  };
}

const tabs = new Map<string, ReturnType<typeof tabState>>();
function read(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function snapshot(token: string | null, issuer: string, audience: string) {
  if (token) {
    try {
      const claims = decodeJwt(token);
      if (
        claims.iss === issuer &&
        claims.aud === audience &&
        typeof claims.sub === "string" &&
        claims.sub.startsWith("human:") &&
        claims.act === undefined &&
        typeof claims.exp === "number" &&
        Number.isFinite(claims.exp)
      ) {
        if (claims.exp <= Date.now() / 1000) {
          return { identity: null, status: "expired" } as const;
        }
        return {
          identity: {
            claims,
            expiresAt: claims.exp,
            token,
            userId: claims.sub,
          },
          status: "active",
        } as const;
      }
    } catch {
      // Corrupt local data is never a usable identity.
    }
  }
  return { identity: null, status: "signed-out" } as const;
}

export function createStranger(
  issuer: string,
  { callbackPath = "/auth/callback" } = {}
) {
  const appOrigin = location.origin;
  const client = config({ appOrigin, callbackPath, issuer });
  const key = `hey-stranger:${issuer}`;
  const pending = `${key}:pending`;
  const tab = tabs.get(key) ?? tabState();
  tabs.set(key, tab);
  function getIdentity() {
    return snapshot(read(key), issuer, client.audience);
  }
  function signOut() {
    tab.revision += 1;
    tab.lastCheck = null;
    tab.checking = undefined;
    try {
      sessionStorage.removeItem(key);
      sessionStorage.removeItem(pending);
    } catch {
      // A sandboxed tab may have no storage at all.
    }
    tab.notify();
  }
  async function signIn({
    displayName = false,
    returnTo = location.pathname + location.search + location.hash,
  }: SignInOptions = {}) {
    tab.revision += 1;
    const { revision } = tab;
    const bundle = await createPkceBundle();
    if (revision !== tab.revision) {
      return;
    }
    try {
      sessionStorage.setItem(
        pending,
        JSON.stringify({
          ...bundle,
          callbackPath,
          expires: Date.now() + 600_000,
          returnTo: safeReturnTo(returnTo),
        })
      );
    } catch (cause) {
      throw new Error("Allow session storage in this tab to sign in.", {
        cause,
      });
    }
    location.assign(createSignInUrl({ displayName, ...client, ...bundle }));
  }
  async function finish(url: URL, autoRedirect: boolean) {
    history.replaceState(null, "", url.pathname);
    const saved = read(pending);
    if (!saved) {
      throw new Error("Missing login transaction");
    }
    const transaction = JSON.parse(saved);
    const states = url.searchParams.getAll("state");
    if (
      transaction.callbackPath !== callbackPath ||
      states.length !== 1 ||
      !states[0] ||
      states[0] !== transaction.state
    ) {
      throw new Error("Invalid login state");
    }
    sessionStorage.removeItem(pending);
    if (!(transaction.expires > Date.now())) {
      throw new Error("Expired login transaction");
    }
    const code = parseCallback(url, transaction.state, callbackPath);
    tab.revision += 1;
    const { revision } = tab;
    const token = await exchangeCode({
      ...client,
      code,
      verifier: transaction.verifier,
    });
    if (revision !== tab.revision) {
      return;
    }
    const { identity } = snapshot(token, issuer, client.audience);
    if (!identity) {
      throw new Error("Invalid identity token");
    }
    try {
      sessionStorage.setItem(key, token);
    } catch (cause) {
      throw new Error("Allow session storage in this tab to sign in.", {
        cause,
      });
    }
    const returnTo = safeReturnTo(transaction.returnTo);
    tab.lastCheck = null;
    tab.notify(identity.expiresAt);
    if (autoRedirect) {
      location.replace(appOrigin + returnTo);
    }
    return returnTo;
  }
  function handleCallback({ autoRedirect = true } = {}): Callback {
    const url = new URL(location.href);
    if (url.pathname !== callbackPath) {
      return Promise.resolve(undefined);
    }
    const running = tab.callback;
    if (
      running?.path === callbackPath &&
      (!url.search || running.href === url.href)
    ) {
      return running.promise;
    }
    const promise = finish(url, autoRedirect).finally(() => {
      if (tab.callback?.promise === promise) {
        tab.callback = undefined;
      }
    });
    tab.callback = { href: url.href, path: callbackPath, promise };
    return promise;
  }
  function checkSessionStatus(): Promise<Check> {
    const { identity, status } = getIdentity();
    if (!identity) {
      return Promise.resolve(status);
    }
    const { token } = identity;
    if (tab.checking?.token === token) {
      return tab.checking.promise;
    }
    const promise = approval(issuer, token)
      .then((result): Check => {
        const current = getIdentity();
        if (
          tab.checking?.promise !== promise ||
          current.identity?.token !== token
        ) {
          return current.status === "active" ? "unavailable" : current.status;
        }
        if (result !== "active" && result !== "unavailable") {
          sessionStorage.removeItem(key);
        }
        if (tab.lastCheck !== result) {
          tab.lastCheck = result;
          tab.notify(getIdentity().identity?.expiresAt);
        }
        return result;
      })
      .finally(() => {
        if (tab.checking?.promise === promise) {
          tab.checking = undefined;
        }
      });
    tab.checking = { promise, token };
    return promise;
  }
  async function checkSession() {
    return (await checkSessionStatus()) === "active";
  }
  function startSessionMonitor() {
    const check = () => {
      checkSession().catch(() => undefined);
    };
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }
  function subscribe(fn: () => void) {
    tab.listeners.add(fn);
    tab.schedule(getIdentity().identity?.expiresAt);
    return () => {
      tab.listeners.delete(fn);
      if (!tab.listeners.size) {
        tab.schedule();
      }
    };
  }
  return {
    checkSession,
    checkSessionStatus,
    getIdentity,
    getLastCheck: () => tab.lastCheck,
    handleCallback,
    signIn,
    signOut,
    startSessionMonitor,
    subscribe,
  };
}
