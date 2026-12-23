import { Hono } from "hono";
import {
  type App,
  type Ctx,
  hash,
  reject,
  requireSession,
  secret,
  sql,
} from "./common";

export async function rotate(c: Ctx, account: string, sessionId?: string) {
  const codes = Array.from({ length: 10 }, () => secret().slice(0, 40));
  const inserts = await Promise.all(
    codes.map(async (code) =>
      sql(
        c,
        sessionId
          ? "INSERT INTO recovery(hash,account) VALUES(?,(SELECT account FROM sessions WHERE account=? AND id=? AND expires>unixepoch()))"
          : "INSERT INTO recovery(hash,account) VALUES(?,?)",
        await hash(code),
        account,
        ...(sessionId ? [sessionId] : [])
      )
    )
  );
  return {
    codes,
    statements: [
      sql(c, "DELETE FROM recovery WHERE account=?", account),
      ...inserts,
    ],
  };
}
export const keys = new Hono<App>();
keys.get("/keys", async (c) => {
  const s = await requireSession(c);
  return c.json(
    (
      await sql(
        c,
        "SELECT id,label FROM passkeys WHERE account=?",
        s.account
      ).all()
    ).results
  );
});
keys.post("/keys", async (c) => {
  const s = await requireSession(c, true);
  const { id, label } = await c.req.json();
  if (typeof id !== "string") {
    return reject();
  }
  if (label === undefined) {
    const removed = await sql(
      c,
      "DELETE FROM passkeys WHERE id=? AND account=? AND EXISTS (SELECT 1 FROM sessions WHERE id=?) AND (SELECT count(*) FROM passkeys WHERE account=?)>1",
      id,
      s.account,
      s.id,
      s.account
    ).run();
    if (!removed.meta.changes) {
      return reject();
    }
  } else {
    if (typeof label !== "string" || !label.trim() || label.length > 50) {
      return reject();
    }
    await sql(
      c,
      "UPDATE passkeys SET label=? WHERE account=? AND id=?",
      label.trim(),
      s.account,
      id
    ).run();
  }
  return c.json({ ok: true });
});
keys.post("/codes", async (c) => {
  const s = await requireSession(c, true);
  const next = await rotate(c, s.account, s.id);
  await c.env.DB.batch(next.statements);
  return c.json({ codes: next.codes });
});
