import { Button } from "@hey-stranger/ui/components/button";
import { KeyRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, passkey, type Result } from "../client";
import { Codes } from "./passkeys";
import { Username } from "./username";

export function Access({
  onReady,
  recovery = false,
}: {
  onReady?: () => void;
  recovery?: boolean;
} = {}) {
  const [existing, setExisting] = useState(false);
  const [recovering, setRecovering] = useState(recovery);
  const [active, setActive] = useState<boolean | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | undefined>(undefined);
  const done = useCallback((result: Result) => {
    setCodes(result.codes);
    setActive(true);
  }, []);
  useEffect(() => {
    api<{ active: boolean }>("session")
      .then((s) => {
        if (s.active && !onReady && !recovery) {
          setExisting(true);
        } else {
          setActive(s.active);
        }
      })
      .catch(() => setError("Unable to check session."));
  }, [onReady, recovery]);
  useEffect(() => {
    if (active && !codes) {
      if (onReady) {
        onReady();
      } else {
        location.replace("/me");
      }
    }
  }, [active, codes, onReady]);
  async function recover() {
    setBusy(true);
    setError("");
    try {
      done(await passkey("recover", code.trim()));
    } catch {
      setCode("");
      setError(
        "Recovery didn’t finish. Check your code or try another unused one."
      );
    } finally {
      setBusy(false);
    }
  }
  if (existing) {
    return (
      <Button asChild className="press w-full">
        <a href="/me">Account settings</a>
      </Button>
    );
  }
  return (
    <fieldset className="access grid min-w-0 gap-3" disabled={busy}>
      {active === undefined && !error && (
        <span role="status">Checking session…</span>
      )}
      {codes !== undefined && (
        <Codes close={() => setCodes(undefined)} codes={codes} />
      )}
      {active === false && !recovering && (
        <>
          <Username done={done} />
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
            recover();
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
