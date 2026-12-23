import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useRef, useState } from "react";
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
  if (error) {
    return (
      <p role="alert">
        Invalid or expired request. Return to the app to start again.
      </p>
    );
  }
  return (
    <div className="controls grid gap-4">
      {consent === undefined ? (
        <Access onReady={submit} />
      ) : (
        <>
          <h2 className="text-2xl">
            Connect to <bdi className="break-all">{consent.origin}</bdi>?
          </h2>
          <p>This app will receive a stable ID unique to this origin.</p>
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
