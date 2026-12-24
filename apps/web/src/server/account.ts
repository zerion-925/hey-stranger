import { Hono } from "hono";
import {
  type App,
  hash,
  now,
  reject,
  requireSession,
  secret,
  sql,
} from "./common";

export const account = new Hono<App>();
account.get("/me", async (c) => {
  const s = await requireSession(c);
  const [profile, keys, apps, sessions, agents, delegations] =
    await Promise.all([
      sql(
        c,
        "SELECT username,name FROM accounts WHERE id=?",
        s.account
      ).first(),
      sql(
        c,
        "SELECT id,label,created,EXISTS(SELECT 1 FROM session_proofs WHERE session=? AND credential=id) AS current FROM passkeys WHERE account=? ORDER BY rowid",
        s.id,
        s.account
      ).all(),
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
      sql(
        c,
        "SELECT id,label,fingerprint,disabled FROM agents WHERE owner=?",
        s.account
      ).all(),
      sql(
        c,
        "SELECT agent,origin,expires FROM delegations JOIN agents ON agent=agents.id WHERE owner=? AND expires>?",
        s.account,
        now()
      ).all(),
    ]);
  return c.json({
    ...profile,
    agents: agents.results,
    apps: apps.results,
    delegations: delegations.results,
    keys: keys.results,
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

account.post("/claim", async (c) => {
  const { code } = (await c.req.json().catch(reject)) ?? {};
  if (typeof code !== "string") {
    return reject();
  }
  const preview = await sql(
    c,
    "SELECT label,fingerprint FROM agents WHERE owner IS NULL AND claim_hash=? AND claim_expires>?",
    await hash(code),
    now()
  ).first();
  return preview ? c.json(preview) : reject();
});

account.post("/agent-key", async (c) => {
  const s = await requireSession(c, true);
  const { id, action, code } = (await c.req.json().catch(reject)) ?? {};
  if (typeof id !== "string") {
    return reject();
  }
  if (action === "disable") {
    const result = await sql(
      c,
      "UPDATE agents SET disabled=1 WHERE id=? AND owner=? AND EXISTS(SELECT 1 FROM sessions WHERE id=?)",
      id,
      s.account,
      s.id
    ).run();
    return result.meta.changes ? c.json({ ok: true }) : reject();
  }
  if (action !== "rotate" || typeof code !== "string") {
    return reject();
  }
  const fingerprint = await sql(
    c,
    `DELETE FROM challenges WHERE id=? AND purpose='agent-key' AND expires>?
    AND EXISTS(SELECT 1 FROM agents WHERE id=? AND owner=?) RETURNING challenge`,
    await hash(code.trim()),
    now(),
    id,
    s.account
  ).first<string>("challenge");
  if (!fingerprint) {
    return reject();
  }
  const changed = await sql(
    c,
    `UPDATE agents SET fingerprint=?,disabled=0 WHERE id=? AND owner=? AND EXISTS(SELECT 1 FROM sessions WHERE id=?)
    AND NOT EXISTS(SELECT 1 FROM agents WHERE fingerprint=?)`,
    fingerprint,
    id,
    s.account,
    s.id,
    fingerprint
  ).run();
  return changed.meta.changes ? c.json({ ok: true }) : reject();
});

account.post("/delegation", async (c) => {
  const s = await requireSession(c, true);
  const { id, origin, action, hours, fingerprint } =
    (await c.req.json().catch(reject)) ?? {};
  if (typeof id !== "string" || typeof origin !== "string") {
    return reject();
  }
  if (action === "revoke") {
    const removed = await sql(
      c,
      `DELETE FROM delegations WHERE agent=? AND origin=?
      AND EXISTS(SELECT 1 FROM agents WHERE id=? AND owner=?)`,
      id,
      origin,
      id,
      s.account
    ).run();
    return removed.meta.changes ? c.json({ ok: true }) : reject();
  }
  if (
    action !== "approve" ||
    typeof fingerprint !== "string" ||
    ![1, 24, 168].includes(hours)
  ) {
    return reject();
  }
  const result = await sql(
    c,
    `INSERT INTO delegations(agent,origin,grant_id,expires)
    SELECT a.id,c.origin,?,? FROM agents a JOIN connections c ON a.owner=c.account
    JOIN sessions s ON s.account=a.owner
    WHERE a.id=? AND a.owner=? AND a.disabled=0 AND a.fingerprint=?
      AND c.origin=? AND c.grant_id IS NOT NULL AND s.id=? AND s.expires>unixepoch()
    ON CONFLICT(agent,origin) DO UPDATE SET grant_id=excluded.grant_id,expires=excluded.expires`,
    secret(),
    now() + hours * 3600,
    id,
    s.account,
    fingerprint,
    origin,
    s.id
  ).run();
  return result.meta.changes ? c.json({ ok: true }) : reject();
});
