import { Button } from "@hey-stranger/ui/components/button";
import {
  browserSupportsWebAuthnAutofill,
  type PublicKeyCredentialRequestOptionsJSON,
  startAuthentication,
  WebAuthnAbortService,
} from "@simplewebauthn/browser";
import { Dice5, Fingerprint } from "lucide-react";
import { useEffect, useState } from "react";
import {
  api,
  login,
  type Registration,
  RequestError,
  type Result,
  register,
} from "../client";

function suggest() {
  const adjectives = [
    "quiet",
    "happy",
    "brave",
    "rosy",
    "misty",
    "swift",
    "cozy",
    "sunny",
    "lucky",
    "tiny",
    "merry",
    "kind",
  ];
  const animals = [
    "otter",
    "panda",
    "fox",
    "hare",
    "wren",
    "orca",
    "seal",
    "owl",
    "lynx",
    "koala",
    "robin",
    "frog",
  ];
  const pick = (words: string[]) =>
    words[Math.floor(Math.random() * words.length)];
  return `${pick(adjectives)}-${pick(animals)}-${Math.floor(10_000 + Math.random() * 90_000)}`;
}

function signInError(e: unknown, creating: boolean) {
  if (e instanceof RequestError) {
    if (e.status === 429) {
      return "Too many username checks. Try later or leave the field blank to use a saved passkey.";
    }
    if (e.status === 409) {
      return "That username was just taken. Choose another one.";
    }
  }
  return creating
    ? "Account creation didn’t finish. Try again."
    : "Couldn’t sign in. Choose the matching passkey or try recovery.";
}

const validName = /^[a-zA-Z0-9_-]{3,32}$/u;
export function Username({ done }: { done: (result: Result) => void }) {
  const [username, setUsername] = useState("");
  const [pending, setPending] = useState<Registration>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [focused, setFocused] = useState(false);
  const canAutofill = focused && !(busy || pending || username);
  useEffect(() => {
    if (!canAutofill) {
      return;
    }
    let cancelled = false;
    async function autofill() {
      if (!(await browserSupportsWebAuthnAutofill()) || cancelled) {
        return;
      }
      const purpose = "autofill";
      const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>(
        "options",
        { purpose }
      );
      if (cancelled) {
        return;
      }
      const response = await startAuthentication({
        optionsJSON,
        useBrowserAutofill: true,
      });
      if (cancelled) {
        return;
      }
      setBusy(true);
      try {
        done(await api<Result>("finish", { purpose, response }));
      } catch {
        setError("Couldn’t sign in. Try again with a saved passkey.");
        setBusy(false);
      }
    }
    // Autofill is optional. Continue also works with an empty username.
    autofill().catch(() => undefined);
    return () => {
      cancelled = true;
      WebAuthnAbortService.cancelCeremony();
    };
  }, [canAutofill, done]);

  async function submit() {
    if (username.trim() && !validName.test(username.trim())) {
      setError("Use 3–32 letters, numbers, hyphens or underscores.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      if (pending) {
        done(await register(pending));
      } else {
        const creation = await login(username);
        if (creation) {
          setPending(creation);
        } else {
          done({});
        }
      }
    } catch (e) {
      setError(signInError(e, !!pending));
      setPending(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {pending ? (
        <>
          <p>
            Create a new account as <strong>{pending.user.name}</strong>?
          </p>
          <Button className="press" disabled={busy} type="submit">
            <Fingerprint aria-hidden="true" />
            Create passkey
          </Button>
          <button
            className="text-link"
            disabled={busy}
            onClick={() => setPending(undefined)}
            type="button"
          >
            Back
          </button>
        </>
      ) : (
        <>
          <div className="username-field">
            <input
              aria-label="Username"
              autoCapitalize="none"
              autoComplete="username webauthn"
              autoCorrect="off"
              disabled={busy}
              maxLength={32}
              name="username"
              onBlur={() => setFocused(false)}
              onChange={(e) => {
                setUsername(e.target.value);
                setError("");
              }}
              onFocus={() => setFocused(true)}
              placeholder="Username"
              spellCheck={false}
              value={username}
            />
            <button
              disabled={busy}
              onClick={() => {
                setUsername(suggest());
                setError("");
              }}
              type="button"
            >
              <Dice5 aria-hidden="true" /> Generate
            </button>
          </div>
          <Button className="press" disabled={busy} type="submit">
            <Fingerprint aria-hidden="true" />
            Continue
          </Button>
        </>
      )}
      {!!error && <p role="alert">{error}</p>}
    </form>
  );
}
