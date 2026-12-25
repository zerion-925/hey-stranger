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
  const latest = useRef(0);
  const [request] = useState(() => {
    const params = new URLSearchParams(location.search);
    if (
      params.getAll("client_id").length > 1 ||
      params.getAll("redirect_uri").length > 1
    ) {
      return null;
    }
    return Object.fromEntries(params);
  });
  const submit = useCallback(
    async (decision?: "allow" | "deny") => {
      if (!decision && latest.current > 0) {
        return;
      }
      latest.current += 1;
      const attempt = latest.current;
      try {
        const result = await api<Consent>("authorize", {
          ...request,
          decision,
          share: { name: shareName.current },
        });
        if (attempt !== latest.current) {
          return;
        }
        if (result.redirect) {
          location.replace(result.redirect);
        } else {
          setConsent(result);
        }
      } catch {
        if (attempt === latest.current) {
          setError(true);
        }
      }
    },
    [request]
  );
  const origin = callbackOrigin(request?.redirect_uri, request?.client_id);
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
