import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useRef, useState } from "react";
import { callbackOrigin } from "../callback";
import { api } from "../client";
import { Access } from "../components/access";

interface Consent {
  name: string | null;
  origin: string;
  redirect?: string;
}
function Authorize() {
  const [consent, setConsent] = useState<Consent | undefined>(undefined);
  const shareName = useRef<string | null>(null);
  const [error, setError] = useState(false);
  const started = useRef(false);
  const [request] = useState(() =>
    Object.fromEntries(new URLSearchParams(location.search))
  );
  const submit = useCallback(
    async (decision?: "allow" | "deny") => {
      if (!decision && started.current) {
        return;
      }
      started.current = true;
      try {
        const result = await api<Consent>("authorize", {
          ...request,
          decision,
          share: { name: shareName.current },
        });
        if (result.redirect) {
          location.replace(result.redirect);
        } else {
          setConsent(result);
        }
      } catch {
        setError(true);
      }
    },
    [request]
  );
  const origin = callbackOrigin(request.redirect_uri);
  if (error || !origin) {
    return (
      <div className="controls grid gap-3">
        <h1>Can’t sign in</h1>
        <p role="alert">Return to the app and start sign-in again.</p>
      </div>
    );
  }
  return (
    <div className="controls grid gap-4">
      {consent === undefined ? (
        <>
          <h1 className="auth-title">Sign in to</h1>
          <bdi className="font-bold break-all">{origin}</bdi>
          <Access onReady={submit} />
          <button
            className="text-link"
            onClick={() => submit("deny")}
            type="button"
          >
            Cancel
          </button>
        </>
      ) : (
        <>
          <h1>Allow sign-in?</h1>
          <p>
            <bdi className="text-foreground font-bold">{consent.origin}</bdi>{" "}
            will receive an ID that only this app uses.
          </p>
          {!!consent.name && (
            <label>
              <input
                onChange={(e) => {
                  shareName.current = e.target.checked ? consent.name : null;
                }}
                type="checkbox"
              />{" "}
              Share name · {consent.name}
            </label>
          )}
          <Button className="press" onClick={() => submit("allow")}>
            Allow
          </Button>
          <Button onClick={() => submit("deny")} variant="outline">
            Deny
          </Button>
        </>
      )}
    </div>
  );
}
export const Route = createFileRoute("/authorize")({ component: Authorize });
