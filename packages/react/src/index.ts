"use client";
import { createStranger, type Fields } from "@hey-stranger/auth";
import { useEffect, useState } from "react";

type Client = ReturnType<typeof createStranger>;
type Snapshot = ReturnType<Client["getIdentity"]>;
const clients = new Map<string, { client: Client; ready: Promise<void> }>();
function connect(issuer: string) {
  const entry = clients.get(issuer);
  if (entry) {
    return entry;
  }
  const client = createStranger(issuer);
  const next = { client, ready: client.handleCallback() };
  clients.set(issuer, next);
  return next;
}
interface StrangerState {
  error: Error | null;
  identity: Snapshot["identity"];
  signIn: (fields?: Fields) => Promise<void>;
  signOut: () => void;
  status: Snapshot["status"] | "loading";
}
export function useStranger(issuer: string): StrangerState {
  const [state, setState] = useState<{
    issuer: string;
    snapshot: Snapshot;
  } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    let live = true;
    const { client, ready } = connect(issuer);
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
  }, [issuer]);
  const snapshot = state?.issuer === issuer ? state.snapshot : null;
  return {
    error,
    identity: snapshot?.identity ?? null,
    signIn: (fields?: Fields) =>
      connect(issuer).client.signIn(fields).catch(setError),
    signOut: () => {
      setError(null);
      connect(issuer).client.signOut();
    },
    status: snapshot?.status ?? "loading",
  };
}
