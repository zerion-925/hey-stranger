import { Hono } from "hono";
import { type App, now, reject, requireSession, sql } from "./common";

export const account = new Hono<App>();
account.get("/me", async (c) => {
  const s = await requireSession(c);
  const [profile, apps, sessions] = await Promise.all([
    sql(c, "SELECT name FROM accounts WHERE id=?", s.account).first(),
    sql(
      c,
      "SELECT origin,share_name FROM connections WHERE account=? AND grant_id IS NOT NULL",
      s.account
    ).all(),
    sql(
      c,
      "SELECT id,created,id=? AS current FROM sessions WHERE account=? AND expires>? ORDER BY created DESC",
      s.id,
      s.account,
      now()
    ).all(),
  ]);
  return c.json({
    ...profile,
    apps: apps.results,
    sessions: sessions.results,
  });
});

account.post("/me", async (c) => {
  const { action, value } = (await c.req.json().catch(reject)) ?? {};
  if (typeof value !== "string") {
    return reject();
  }
  const s = await requireSession(c, true);
  const owner = s.account;
  const commands: D1PreparedStatement[] = [];
  switch (action) {
    case "name":
      if (value.length > 60) {
        return reject();
      }
      commands.push(
        sql(
          c,
          "UPDATE accounts SET name=? WHERE id=?",
          value.trim() || null,
          owner
        )
      );
      break;
    case "disconnect":
      commands.push(
        sql(
          c,
          "UPDATE connections SET grant_id=NULL,share_name=0 WHERE account=? AND origin=?",
          owner,
          value
        )
      );
      break;
    case "end":
      commands.push(
        value === "all"
          ? sql(c, "DELETE FROM sessions WHERE account=?", owner)
          : sql(
              c,
              "DELETE FROM sessions WHERE account=? AND id=?",
              owner,
              value
            )
      );
      break;
    case "delete":
      if (value !== "DELETE") {
        return reject();
      }
      commands.push(
        sql(c, "DELETE FROM challenges WHERE account=?", owner),
        sql(
          c,
          "DELETE FROM accounts WHERE id=? AND EXISTS(SELECT 1 FROM sessions WHERE id=?)",
          owner,
          s.id
        )
      );
      break;
    default:
      return reject();
  }
  await c.env.DB.batch(commands);
  return c.json({ ok: true });
});
