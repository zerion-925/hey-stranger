import { Button } from "@hey-stranger/ui/components/button";
import { Fingerprint, KeyRound, UserRoundPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { api, passkey } from "../client";

interface Key {
  id: string;
  label: string;
}
export function Access({
  onReady,
  recovery = false,
}: {
  onReady?: () => void;
  recovery?: boolean;
} = {}) {
  const [recovering, setRecovering] = useState(recovery);
  const [active, setActive] = useState<boolean | undefined>(undefined);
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
        setRecovering(recovery);
        setKeys([]);
        setCodes(undefined);
      } else {
        const result = await passkey(action, code.trim());
        setRecovering(false);
        setCode("");
        setCodes(result.codes);
        setActive(true);
      }
    } catch {
      if (action === "recover") {
        setCode("");
        setError(
          "Recovery didn’t finish. Check your code or try another unused one."
        );
        return;
      }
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
    <fieldset className="access grid min-w-0 gap-3" disabled={busy}>
      {active === undefined && !error && (
        <span role="status">Checking session…</span>
      )}
      {active && recovery && !codes && <h1>Your account</h1>}
      {active === true && (
        <>
          {codes ? (
            <>
              <h1>Save your recovery codes</h1>
              <p>
                Keep these single-use codes somewhere safe. You won’t see them
                again.
              </p>
              <textarea
                aria-label="Recovery codes"
                className="codes"
                readOnly
                rows={10}
                value={codes.join("\n")}
                wrap="off"
              />
              <a
                className="text-link"
                download="recovery.txt"
                href={`data:text/plain;charset=utf-8,${encodeURIComponent(codes.join("\n"))}`}
              >
                Download codes
              </a>
              <Button className="press" onClick={() => setCodes(undefined)}>
                I saved my codes
              </Button>
            </>
          ) : (
            <>
              <Button asChild className="press">
                <a href="/me">Account settings</a>
              </Button>
              <Button
                aria-expanded={keys.length > 0}
                onClick={() => (keys.length > 0 ? setKeys([]) : run("list"))}
                variant="outline"
              >
                Manage passkeys
              </Button>
              {keys.length > 0 && (
                <>
                  {keys.map((key) => (
                    <form
                      className="key-row"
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
                        className="min-w-0"
                        defaultValue={key.label}
                        maxLength={50}
                        name="label"
                        required
                      />
                      <Button type="submit" variant="outline">
                        Save
                      </Button>
                      <Button
                        disabled={keys.length === 1}
                        onClick={() => run("keys", { id: key.id })}
                        type="button"
                        variant="destructive"
                      >
                        Revoke
                      </Button>
                    </form>
                  ))}
                  <Button className="press" onClick={() => run("add")}>
                    Add passkey
                  </Button>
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
      {active === false && !recovering && (
        <>
          <Button className="press" onClick={() => run("login")}>
            <Fingerprint aria-hidden="true" />
            Sign in with a passkey
          </Button>
          <Button onClick={() => run("register")} variant="outline">
            <UserRoundPlus aria-hidden="true" />
            Create an account
          </Button>
          {onReady ? (
            <button
              className="text-link"
              onClick={() => {
                setError("");
                setRecovering(true);
              }}
              type="button"
            >
              Use a recovery code
            </button>
          ) : (
            <a className="text-link" href="/recover">
              Use a recovery code
            </a>
          )}
        </>
      )}
      {active === false && recovering && (
        <form
          className="recovery"
          onSubmit={(e) => {
            e.preventDefault();
            run("recover");
          }}
        >
          <h1>Recover your account</h1>
          <p>
            Enter an unused code to replace your passkeys and sign out all
            devices.
          </p>
          <label>
            Recovery code
            <input
              autoComplete="off"
              onChange={(e) => setCode(e.target.value)}
              placeholder="Paste your code"
              required
              type="password"
              value={code}
            />
          </label>
          <p className="text-sm">
            Starting recovery uses this code, even if you cancel.
          </p>
          <Button className="press" disabled={!code.trim()} type="submit">
            <KeyRound aria-hidden="true" />
            Register replacement passkey
          </Button>
          {onReady ? (
            <button
              className="text-link"
              onClick={() => {
                setRecovering(false);
                setCode("");
                setError("");
              }}
              type="button"
            >
              Back to sign in
            </button>
          ) : (
            <a className="text-link" href="/auth">
              Back to sign in
            </a>
          )}
        </form>
      )}
      {!!error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
