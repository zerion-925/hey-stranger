import { Button } from "@hey-stranger/ui/components/button";
import { useEffect, useState } from "react";
import { api, passkey } from "../client";

export function Access() {
  const [active, setActive] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ active: boolean }>("session")
      .then((s) => setActive(s.active))
      .catch(() => setError("Unable to check your session."));
  }, []);
  async function run(action: "login" | "register" | "logout") {
    setBusy(true);
    setError("");
    try {
      if (action === "logout") {
        await api("logout", {});
      } else {
        await passkey(action);
      }
      setActive(action !== "logout");
    } catch {
      setError("Couldn’t complete that request. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-3">
      {active === true && (
        <>
          <p>Signed in with your passkey.</p>
          <Button disabled={busy} onClick={() => run("logout")}>
            Sign out
          </Button>
        </>
      )}
      {active === false && (
        <>
          <Button
            className="press"
            disabled={busy}
            onClick={() => run("login")}
          >
            Sign in with a passkey
          </Button>
          <Button
            disabled={busy}
            onClick={() => run("register")}
            variant="outline"
          >
            Create an account
          </Button>
        </>
      )}
      {!!error && <p role="alert">{error}</p>}
    </div>
  );
}
