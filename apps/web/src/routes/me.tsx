import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { api } from "../client";
import { Access } from "../components/access";
import {
  AgentSettings,
  type Delegation,
  type OwnedAgent,
} from "../components/agent-settings";
import { type Key, Passkeys } from "../components/passkeys";

interface Profile {
  agents: OwnedAgent[];
  apps: { origin: string; share_name: number }[];
  delegations: Delegation[];
  keys: Key[];
  name: string | null;
  sessions: { id: string; current: number; created: number }[];
  username: string;
}
function Settings() {
  const [data, setData] = useState<Profile | undefined>(undefined);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => setData(await api<Profile>("me")), []);
  useEffect(() => {
    load().catch(() => setMessage("Sign in to view settings."));
  }, [load]);
  async function change(action: string, value: string) {
    try {
      await api("me", { action, value });
      if (
        action === "delete" ||
        (action === "end" &&
          (value === "all" ||
            data?.sessions.some((s) => s.id === value && s.current)))
      ) {
        location.replace("/auth");
        return;
      }
      setMessage("Saved.");
      await load();
    } catch {
      setMessage(
        "Check your input or sign in again. Changes need a recent passkey sign-in."
      );
    }
  }
  return (
    <div className="controls settings grid gap-4 break-words">
      <h1 className="auth-title">Account settings</h1>
      {!!message && <p role="status">{message}</p>}
      {!data && message.length > 0 && (
        <Access onReady={() => location.reload()} />
      )}
      {data !== undefined && (
        <>
          <div className="app-row">
            <strong>{data.username}</strong>
            <Button
              onClick={async () => {
                try {
                  await api("logout", {});
                  location.replace("/auth");
                } catch {
                  setMessage("Couldn’t sign out. Try again.");
                }
              }}
              variant="outline"
            >
              Sign out
            </Button>
          </div>
          <h2>Passkeys</h2>
          <Passkeys keys={data.keys} reload={load} />
          <h2>Profile</h2>
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              change("name", String(new FormData(e.currentTarget).get("name")));
            }}
          >
            <label>
              Display name{" "}
              <input
                className="border p-2"
                defaultValue={data.name ?? ""}
                maxLength={60}
                name="name"
              />
            </label>
            <Button>Save name</Button>
          </form>
          <h2>Connected apps</h2>
          {data.apps.length === 0 && <p>No connected apps</p>}
          {data.apps.map((a) => (
            <div className="app-row" key={a.origin}>
              <p>
                <bdi>{a.origin}</bdi>
                {a.share_name ? " · Name shared" : ""}
              </p>
              <Button
                onClick={() => change("disconnect", a.origin)}
                variant="outline"
              >
                Disconnect
              </Button>
            </div>
          ))}
          {data.agents.length > 0 && (
            <>
              <h2>Claimed agents</h2>
              {data.agents.map((agent) => (
                <AgentSettings
                  agent={agent}
                  grants={data.delegations.filter(
                    (grant) => grant.agent === agent.id
                  )}
                  key={agent.id}
                  origins={data.apps.map((app) => app.origin)}
                  reload={load}
                />
              ))}
            </>
          )}
          <h2>Sessions</h2>
          {data.sessions.map((s) => (
            <Button
              key={s.id}
              onClick={() => change("end", s.id)}
              variant="outline"
            >
              End{" "}
              {s.current
                ? "this session"
                : new Date(s.created * 1000).toLocaleString()}
            </Button>
          ))}
          <Button onClick={() => change("end", "all")} variant="outline">
            Sign out everywhere
          </Button>
          <details className="deletion">
            <summary>Delete account</summary>
            <p>
              All passkeys, app identities and claimed agents will be lost. This
              cannot be undone. Apps may keep their own records.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                change(
                  "delete",
                  String(new FormData(e.currentTarget).get("confirm"))
                );
              }}
            >
              <label>
                Type DELETE to confirm
                <input
                  aria-label="Type DELETE"
                  name="confirm"
                  pattern="DELETE"
                  placeholder="Type DELETE"
                  required
                />
              </label>
              <Button variant="destructive">Delete permanently</Button>
            </form>
          </details>
        </>
      )}
    </div>
  );
}
export const Route = createFileRoute("/me")({ component: Settings });
