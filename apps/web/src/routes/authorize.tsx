import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useRef, useState } from "react";
import { api } from "../client";
import { Access } from "../components/access";

function Authorize() {
  const [origin, setOrigin] = useState("");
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
        const result = await api<{ origin: string; redirect?: string }>(
          "authorize",
          { ...request, decision }
        );
        if (result.redirect) {
          location.replace(result.redirect);
        } else {
          setOrigin(result.origin);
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
      {origin.length > 0 ? (
        <>
          <h2 className="text-2xl">
            Connect to <bdi className="break-all">{origin}</bdi>?
          </h2>
          <p>This app will receive a stable ID unique to this origin.</p>
          <Button className="press" onClick={() => submit("allow")}>
            Allow
          </Button>
          <Button onClick={() => submit("deny")} variant="outline">
            Deny
          </Button>
        </>
      ) : (
        <Access onReady={submit} />
      )}
    </div>
  );
}
export const Route = createFileRoute("/authorize")({ component: Authorize });
