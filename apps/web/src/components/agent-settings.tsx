import { Button } from "@hey-stranger/ui/components/button";
import { useState } from "react";
import { api } from "../client";

export interface OwnedAgent {
  disabled: number;
  fingerprint: string;
  id: string;
  label: string;
}

export function AgentSettings({
  agent,
  reload,
}: {
  agent: OwnedAgent;
  reload: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(action: string, code?: string) {
    setBusy(true);
    setError("");
    try {
      await api("agent-key", { action, code, id: agent.id });
      await reload();
    } catch {
      setError("Check the code or sign in again with your passkey.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="grid min-w-0 gap-3 border p-4" disabled={busy}>
      <legend className="px-1 font-bold">
        <bdi>{agent.label}</bdi>
      </legend>
      <span>{agent.disabled ? "Key revoked" : "Active key"}</span>
      <code className="text-xs break-all">{agent.fingerprint}</code>
      <details>
        <summary>Manage key</summary>
        <p className="my-2 text-sm">
          Prepare a new key in your agent. Enter its single-use replacement code
          here. Never paste a private key.
        </p>
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            change("rotate", String(new FormData(form).get("code")));
            form.reset();
          }}
        >
          <input
            aria-label="Replacement code"
            autoComplete="off"
            className="min-w-0 border p-2"
            name="code"
            required
            type="password"
          />
          <Button>Replace key</Button>
        </form>
        {!agent.disabled && (
          <Button
            className="mt-2 w-full"
            onClick={() => change("disable")}
            variant="destructive"
          >
            Revoke agent key
          </Button>
        )}
      </details>
      {!!error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
