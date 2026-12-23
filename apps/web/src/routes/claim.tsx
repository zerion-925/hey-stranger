import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api, passkey } from "../client";

function Claim() {
  const [code] = useState(() => location.hash.slice(1));
  const [agent, setAgent] = useState<
    { label: string; fingerprint: string } | undefined
  >(undefined);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    history.replaceState(history.state, "", "/claim");
    api<{ label: string; fingerprint: string }>("claim", { code })
      .then(setAgent)
      .catch(() => setError("This claim link is invalid or has expired."));
  }, [code]);
  async function confirm() {
    setBusy(true);
    try {
      await passkey("claim", code);
      location.replace("/me");
    } catch {
      setError("Claim failed. Check your passkey or request a new link.");
      setBusy(false);
    }
  }
  return (
    <div className="controls grid gap-5">
      <h1>Claim an agent</h1>
      {agent !== undefined && (
        <>
          <p>Check that the name and fingerprint match your agent.</p>
          <div className="grid gap-2 border p-4 break-all">
            <bdi>{agent.label}</bdi>
            <code className="text-xs">{agent.fingerprint}</code>
          </div>
          <p>
            Ownership is permanent. Deleting your account also deletes this
            agent.
          </p>
          <p>App access requires separate approval.</p>
          <Button className="press" disabled={busy} onClick={confirm}>
            Claim with a passkey
          </Button>
        </>
      )}
      {!!error && <p role="alert">{error}</p>}
      <a className="text-link" href="/auth">
        Cancel
      </a>
    </div>
  );
}
export const Route = createFileRoute("/claim")({ component: Claim });
