import { Button } from "@hey-stranger/ui/components/button";
import { useState } from "react";
import { api, passkey } from "../client";

export function Codes({
  codes,
  close,
}: {
  codes: string[];
  close: () => void;
}) {
  return (
    <>
      <h1>Save your recovery codes</h1>
      <p>
        Keep these single-use codes somewhere safe. You won’t see them again.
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
      <Button className="press" onClick={close}>
        I saved my codes
      </Button>
    </>
  );
}

export interface Key {
  id: string;
  label: string;
}

export function Passkeys({
  keys,
  reload,
}: {
  keys: Key[];
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [codes, setCodes] = useState<string[] | undefined>(undefined);
  async function run(action: "add" | "keys" | "codes", data?: unknown) {
    setBusy(true);
    setError("");
    try {
      if (action === "codes") {
        setCodes((await api<{ codes: string[] }>("codes", {})).codes);
        return;
      }
      if (action === "keys") {
        await api("keys", data);
      } else {
        await passkey("add");
      }
      await reload();
    } catch {
      setError("Couldn’t make that change. Try signing out and back in.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="access grid min-w-0 gap-3" disabled={busy}>
      {codes ? (
        <Codes close={() => setCodes(undefined)} codes={codes} />
      ) : (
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
      {!!error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
