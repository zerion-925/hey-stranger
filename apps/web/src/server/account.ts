import { Hono } from "hono";
import {
  type App,
  type Ctx,
  hash,
  limit,
  now,
  reject,
  requireSession,
  secret,
  sql,
} from "./common";

export const account = new Hono<App>();
account.get("/me", async (c) => {
  const s = await requireSession(c);
  const [profile, apps, sessions] = await Promise.all([
    sql(c, "SELECT name,email FROM accounts WHERE id=?", s.account).first(),
    sql(
      c,
      "SELECT origin,share_name,share_email FROM connections WHERE account=? AND grant_id IS NOT NULL",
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
    mail: !!(c.env.MAIL_ENDPOINT && c.env.MAIL_TOKEN),
    sessions: sessions.results,
  });
});
async function send(c: Ctx, owner: string, email: string) {
  const endpoint = c.env.MAIL_ENDPOINT;
  if (
    !(endpoint && c.env.MAIL_TOKEN) ||
    new URL(endpoint).protocol !== "https:" ||
    email.length > 254 ||
    !emailPattern.test(email)
  ) {
    return reject();
  }
  await limit(c, `mail:${owner}`, 3);
  await limit(c, `address:${email.toLowerCase()}`, 5);
  const token = secret();
  await sql(
    c,
    "INSERT OR REPLACE INTO verification VALUES(?,?,?,?)",
    owner,
    email,
    await hash(token),
    now() + 900
  ).run();
  const result = await fetch(endpoint, {
    body: JSON.stringify({
      to: email,
      url: `${c.env.ISSUER}/me#verify=${token}`,
    }),
    headers: {
      Authorization: `Bearer ${c.env.MAIL_TOKEN}`,
      "Content-Type": "application/json",
    },
    method: "POST",
    redirect: "error",
  });
  if (!result.ok) {
    return reject();
  }
}
const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/u;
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
    case "email":
      if (value) {
        await send(c, owner, value);
        return c.json({ sent: true });
      }
      commands.push(
        sql(c, "DELETE FROM verification WHERE account=?", owner),
        sql(c, "UPDATE accounts SET email=NULL WHERE id=?", owner)
      );
      break;
    case "verify": {
      const proof = await hash(value);
      const result = await c.env.DB.batch([
        sql(
          c,
          "UPDATE accounts SET email=(SELECT email FROM verification WHERE account=?) WHERE id=? AND EXISTS(SELECT 1 FROM verification WHERE account=? AND hash=? AND expires>?)",
          owner,
          owner,
          owner,
          proof,
          now()
        ),
        sql(
          c,
          "DELETE FROM verification WHERE account=? AND hash=?",
          owner,
          proof
        ),
      ]);
      if (!result[0]?.meta.changes) {
        return reject();
      }
      return c.json({ ok: true });
    }
    case "disconnect":
      commands.push(
        sql(
          c,
          "UPDATE connections SET grant_id=NULL,share_name=0,share_email=0 WHERE account=? AND origin=?",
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
