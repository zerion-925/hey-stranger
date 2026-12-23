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
      <h2 className="text-3xl font-bold">claim an agent</h2>
      {agent !== undefined && (
        <>
          <p>
            Check the name and key fingerprint against your agent before
            continuing.
          </p>
          <div className="grid gap-2 border p-4 break-all">
            <bdi>{agent.label}</bdi>
            <code className="text-xs">{agent.fingerprint}</code>
          </div>
          <p>
            The passkey you choose will permanently link this agent to its
            account. You cannot transfer it. Deleting that account deletes this
            agent too.
          </p>
          <p>This gives the agent no access to your apps.</p>
          <Button className="press" disabled={busy} onClick={confirm}>
            Claim with a passkey
          </Button>
        </>
      )}
      {!!error && <p role="alert">{error}</p>}
      <a href="/">Cancel</a>
    </div>
  );
}
export const Route = createFileRoute("/claim")({ component: Claim });
