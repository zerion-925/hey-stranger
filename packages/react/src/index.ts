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
  error: Error | null;
  identity: Snapshot["identity"];
  signIn: (fields?: SignInOptions) => Promise<void>;
  signOut: () => void;
  status: Snapshot["status"] | "loading";
}
export function useStranger(
  issuer: string,
  { callbackPath = "/auth/callback" } = {}
): StrangerState {
  const [state, setState] = useState<{
    issuer: string;
    snapshot: Snapshot;
  } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    let live = true;
    const { client, ready } = connect(issuer, callbackPath);
    function refresh() {
      if (live) {
        setState({ issuer, snapshot: client.getIdentity() });
      }
    }
    const unsubscribe = client.subscribe(refresh);
    ready.then(refresh).catch((e) => {
      if (live) {
        setError(e);
        refresh();
      }
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, [issuer, callbackPath]);
  const snapshot = state?.issuer === issuer ? state.snapshot : null;
  return {
    error,
    identity: snapshot?.identity ?? null,
    signIn: (fields?: SignInOptions) =>
      connect(issuer, callbackPath).client.signIn(fields).catch(setError),
    signOut: () => {
      setError(null);
      connect(issuer, callbackPath).client.signOut();
    },
    status: snapshot?.status ?? "loading",
  };
}
