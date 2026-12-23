import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useRef, useState } from "react";
import { api } from "../client";
import { Access } from "../components/access";

interface Consent {
  email?: string;
  name?: string;
  origin: string;
  redirect?: string;
}
function Authorize() {
  const [consent, setConsent] = useState<Consent | undefined>(undefined);
  const share = useRef<Record<string, string>>({});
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
          share: share.current,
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
          {(["name", "email"] as const).map((field) => {
            const value = consent[field];
            return value ? (
              <label key={field}>
                <input
                  onChange={(e) => {
                    share.current[field] = e.target.checked ? value : "";
                  }}
                  type="checkbox"
                />{" "}
                Share {field} · {value}
              </label>
            ) : null;
          })}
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
