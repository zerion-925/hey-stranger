import { Button } from "@hey-stranger/ui/components/button";
import { useEffect, useState } from "react";
import { api, passkey } from "../client";

interface Key {
  id: string;
  label: string;
}
export function Access({ onReady }: { onReady?: () => void } = {}) {
  const [active, setActive] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | undefined>(undefined);
  const [keys, setKeys] = useState<Key[]>([]);
  useEffect(() => {
    api<{ active: boolean }>("session")
      .then((s) => setActive(s.active))
      .catch(() => setError("Unable to check session."));
  }, []);
  useEffect(() => {
    if (active && !codes) {
      onReady?.();
    }
  }, [active, codes, onReady]);
  async function run(
    action:
      | "add"
      | "keys"
      | "list"
      | "codes"
      | "logout"
      | "login"
      | "register"
      | "recover",
    data?: unknown
  ) {
    setBusy(true);
    setError("");
    try {
      if (action === "keys" || action === "list" || action === "add") {
        if (action === "keys") {
          await api("keys", data);
        }
        if (action === "add") {
          await passkey("add");
        }
        setKeys(await api<Key[]>("keys"));
      } else if (action === "codes") {
        setCodes((await api<{ codes: string[] }>("codes", {})).codes);
      } else if (action === "logout") {
        await api("logout", {});
        setActive(false);
        setKeys([]);
        setCodes(undefined);
      } else {
        const result = await passkey(action, code);
        setCode("");
        setCodes(result.codes);
        setActive(true);
      }
    } catch {
      setError(
        active
          ? "Try signing out and signing back in to make changes."
          : "Couldn’t complete that request. Try again."
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="grid min-w-0 gap-3" disabled={busy}>
      {active === true && (
        <>
          {codes ? (
            <>
              <h3>Save your single-use recovery codes</h3>
              <p>
                Without a passkey or a code you’ll lose access. These codes
                appear only once.
              </p>
              <textarea
                aria-label="Recovery codes"
                className="w-full font-mono text-xs"
                readOnly
                rows={10}
                value={codes.join("\n")}
              />
              <a
                className="underline"
                download="recovery.txt"
                href={`data:text/plain;charset=utf-8,${encodeURIComponent(codes.join("\n"))}`}
              >
                Download codes
              </a>
              <Button onClick={() => setCodes(undefined)}>
                I saved my codes
              </Button>
            </>
          ) : (
            <>
              <a className="underline" href="/me">
                Account settings
              </a>
              <Button onClick={() => run("list")}>Manage passkeys</Button>
              {keys.length > 0 && (
                <>
                  {keys.map((key) => (
                    <form
                      className="flex flex-wrap gap-2"
                      key={key.id}
                      onSubmit={(event) => {
                        event.preventDefault();
                        run("keys", {
                          id: key.id,
                          label: new FormData(event.currentTarget).get("label"),
                        });
                      }}
                    >
                      <input
                        aria-label="Passkey label"
                        className="min-w-0 flex-1 border p-2"
                        defaultValue={key.label}
                        maxLength={50}
                        name="label"
                        required
                      />
                      <Button type="submit">Save</Button>
                      <Button
                        disabled={keys.length === 1}
                        onClick={() => run("keys", { id: key.id })}
                        type="button"
                      >
                        Revoke
                      </Button>
                    </form>
                  ))}
                  <Button onClick={() => run("add")}>Add passkey</Button>
                  <Button onClick={() => run("codes")} variant="outline">
                    Replace all recovery codes
                  </Button>
                </>
              )}
            </>
          )}
          <Button onClick={() => run("logout")} variant="outline">
            Sign out
          </Button>
        </>
      )}
      {active === false && (
        <>
          <Button className="press" onClick={() => run("login")}>
            Sign in with a passkey
          </Button>
          <Button onClick={() => run("register")} variant="outline">
            Create an account
          </Button>
          <details open={location.pathname === "/recover"}>
            <summary>Recover account</summary>
            <p>
              One code starts a single attempt. Completing recovery replaces all
              passkeys and signs out other devices.
            </p>
            <input
              aria-label="Recovery code"
              autoComplete="off"
              className="my-2 w-full border p-2"
              onChange={(e) => setCode(e.target.value)}
              type="password"
              value={code}
            />
            <Button disabled={!code.trim()} onClick={() => run("recover")}>
              Register replacement passkey
            </Button>
          </details>
        </>
      )}
      {!!error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
