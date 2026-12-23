import { Button } from "@hey-stranger/ui/components/button";
import { useState } from "react";
import { api } from "../client";

export interface OwnedAgent {
  disabled: number;
  fingerprint: string;
  id: string;
  label: string;
}

export interface Delegation {
  agent: string;
  expires: number;
  origin: string;
}

export function AgentSettings({
  origins,
  grants,
  agent,
  reload,
}: {
  agent: OwnedAgent;
  origins: string[];
  grants: Delegation[];
  reload: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(action: string, fields: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    try {
      await api(
        action === "approve" || action === "revoke"
          ? "delegation"
          : "agent-key",
        { action, ...fields, fingerprint: agent.fingerprint, id: agent.id }
      );
      await reload();
    } catch {
      setError("Check the request or sign in again with your passkey.");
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
            change("rotate", { code: String(new FormData(form).get("code")) });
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
      {agent.disabled === 0 && (
        <>
          <h4 className="font-bold">Act on my behalf</h4>
          {grants.map((grant) => (
            <div className="grid gap-1" key={grant.origin}>
              <bdi>{grant.origin}</bdi>
              <span className="text-sm">
                Until {new Date(grant.expires * 1000).toLocaleString()}
              </span>
              <Button
                onClick={() => change("revoke", { origin: grant.origin })}
                variant="outline"
              >
                Revoke delegation
              </Button>
            </div>
          ))}
          {origins.length === 0 ? (
            <p>Connect an app first to allow delegation.</p>
          ) : (
            <form
              className="grid min-w-0 gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                change("approve", {
                  hours: Number(data.get("hours")),
                  origin: data.get("origin"),
                });
              }}
            >
              <p className="text-sm">
                The selected app will see your ID and the agent’s ID together.
                The app decides which actions the agent may take.
              </p>
              <label>
                Connected app
                <select
                  className="bg-background block w-full border p-2"
                  defaultValue=""
                  name="origin"
                  required
                >
                  <option disabled value="">
                    Choose an app
                  </option>
                  {origins.map((origin) => (
                    <option key={origin} value={origin}>
                      {origin}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Access duration
                <select
                  className="bg-background block w-full border p-2"
                  name="hours"
                >
                  <option value="1">1 hour</option>
                  <option value="24">24 hours</option>
                  <option value="168">7 days</option>
                </select>
              </label>
              <Button>Approve delegation</Button>
            </form>
          )}
        </>
      )}
      {!!error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
