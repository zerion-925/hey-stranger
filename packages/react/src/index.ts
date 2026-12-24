"use client";
import { createStranger, type SignInOptions } from "@hey-stranger/auth";
import { useEffect, useState } from "react";

type Client = ReturnType<typeof createStranger>;
type Snapshot = ReturnType<Client["getIdentity"]>;
const clients = new Map<
  string,
  { client: Client; ready: ReturnType<Client["handleCallback"]> }
>();
function connect(issuer: string, callbackPath: string) {
  const key = JSON.stringify([issuer, callbackPath]);
  const entry = clients.get(key);
  if (entry) {
    return entry;
  }
  const client = createStranger(issuer, { callbackPath });
  const next = { client, ready: client.handleCallback() };
  clients.set(key, next);
  return next;
}
interface StrangerState {
  checkSession: Client["checkSession"];
  checkSessionStatus: Client["checkSessionStatus"];
  error: Error | null;
  identity: Snapshot["identity"];
  lastCheck: ReturnType<Client["getLastCheck"]>;
  signIn: (fields?: SignInOptions) => Promise<void>;
  signOut: () => void;
  status: Snapshot["status"] | "loading";
}
export function useStranger(
  issuer: string,
  { callbackPath = "/auth/callback", checkOnFocus = false } = {}
): StrangerState {
  const [state, setState] = useState<{
    issuer: string;
    snapshot: Snapshot;
    lastCheck: StrangerState["lastCheck"];
  } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    let live = true;
    const { client, ready } = connect(issuer, callbackPath);
    function refresh() {
      if (live) {
        setState({
          issuer,
          lastCheck: client.getLastCheck(),
          snapshot: client.getIdentity(),
        });
      }
    }
    const unsubscribe = client.subscribe(refresh);
    const stop = checkOnFocus ? client.startSessionMonitor() : undefined;
    setError(null);
    ready.then(refresh).catch((e) => {
      if (live) {
        setError(e);
        refresh();
      }
    });
    return () => {
      live = false;
      stop?.();
      unsubscribe();
    };
  }, [issuer, callbackPath, checkOnFocus]);
  const snapshot = state?.issuer === issuer ? state.snapshot : null;
  return {
    checkSession: () => connect(issuer, callbackPath).client.checkSession(),
    checkSessionStatus: () =>
      connect(issuer, callbackPath).client.checkSessionStatus(),
    error,
    identity: snapshot?.identity ?? null,
    lastCheck: state?.issuer === issuer ? state.lastCheck : null,
    signIn: (fields?: SignInOptions) =>
      connect(issuer, callbackPath).client.signIn(fields).catch(setError),
    signOut: () => {
      setError(null);
      connect(issuer, callbackPath).client.signOut();
    },
    status: snapshot?.status ?? "loading",
  };
}
