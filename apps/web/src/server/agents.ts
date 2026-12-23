import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  calculateJwkThumbprint,
  EmbeddedJWK,
  exportJWK,
  jwtVerify,
} from "jose";
import { callback, identityToken } from "./authorization";
import {
  type App,
  type Ctx,
  hash,
  limit,
  now,
  reject,
  secret,
  sql,
} from "./common";

export const agents = new Hono<App>();
agents.use("*", bodyLimit({ maxSize: 8192 }));
agents.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (
    new URL(c.req.url).origin !== c.env.ISSUER ||
    c.req.header("origin") ||
    !c.req.header("content-type")?.startsWith("application/json")
  ) {
    return reject();
  }
  await limit(c, `agent:${c.req.header("cf-connecting-ip") ?? "local"}`, 300);
  await next();
});
agents.post("/challenge", async (c) => {
  const nonce = secret();
  await c.env.DB.batch([
    sql(c, "DELETE FROM challenges WHERE expires<=?", now()),
    sql(
      c,
      "INSERT INTO challenges(id,purpose,challenge,expires) VALUES(?,'agent','',?)",
      await hash(nonce),
      now() + 60
    ),
  ]);
  return c.json({ nonce });
});

async function prove(c: Ctx) {
  const { proof } = (await c.req.json().catch(reject)) ?? {};
  const audience = `${c.env.ISSUER}/agent/prove`;
  if (typeof proof !== "string") {
    return reject();
  }
  const { payload, key } = await jwtVerify(proof, EmbeddedJWK, {
    algorithms: ["ES256"],
    audience,
    maxTokenAge: 60,
    requiredClaims: ["exp", "jti"],
    typ: "hey-stranger-proof+jwt",
  }).catch(reject);
  if (
    payload.aud !== audience ||
    typeof payload.jti !== "string" ||
    !(await sql(
      c,
      "DELETE FROM challenges WHERE id=? AND purpose='agent' AND expires>? RETURNING id",
      await hash(payload.jti),
      now()
    ).first())
  ) {
    return reject();
  }
  // Identify the verified key, never a caller-supplied agent ID.
  const fingerprint = await calculateJwkThumbprint(await exportJWK(key));
  return { fingerprint, payload };
}

agents.post("/prove", async (c) => {
  const { fingerprint, payload } = await prove(c);
  if (payload.action === "register") {
    const { label } = payload;
    if (typeof label !== "string" || !label.trim() || label.length > 60) {
      return reject();
    }
    // Retry a lost registration response only for the same active key and label.
    const created = await sql(
      c,
      `INSERT INTO agents(id,fingerprint,label) VALUES(?,?,?)
       ON CONFLICT(fingerprint) DO UPDATE SET label=excluded.label
       WHERE agents.label=excluded.label AND agents.disabled=0 RETURNING id`,
      secret(),
      fingerprint,
      label.trim()
    ).first();
    if (!created) {
      return reject();
    }
    return c.json({ fingerprint });
  }
  if (payload.action === "prepare-key") {
    const code = secret();
    await sql(
      c,
      "INSERT INTO challenges(id,purpose,challenge,expires) VALUES(?,'agent-key',?,?)",
      await hash(code),
      fingerprint,
      now() + 300
    ).run();
    return c.json({ code, fingerprint });
  }
  if (payload.action === "claim") {
    const token = secret();
    const result = await sql(
      c,
      "UPDATE agents SET claim_hash=?,claim_expires=? WHERE fingerprint=? AND owner IS NULL AND disabled=0",
      await hash(token),
      now() + 300,
      fingerprint
    ).run();
    if (!result.meta.changes) {
      return reject();
    }
    return c.json({ fingerprint, url: `${c.env.ISSUER}/claim#${token}` });
  }
  const agent = await sql(
    c,
    "SELECT id FROM agents WHERE fingerprint=? AND disabled=0",
    fingerprint
  ).first<string>("id");
  if (!agent) {
    return reject();
  }
  if (
    (payload.action !== "sign-in" && payload.action !== "delegate") ||
    typeof payload.origin !== "string"
  ) {
    return reject();
  }
  const origin = callback(`${payload.origin}/auth/callback`);
  const connection = await sql(
    c,
    `INSERT INTO agent_apps(agent,origin,subject,grant_id)
    SELECT id,?,?,? FROM agents WHERE id=? AND fingerprint=? AND disabled=0
    ON CONFLICT(agent,origin) DO UPDATE SET origin=excluded.origin
    RETURNING subject,grant_id`,
    origin,
    `agent:${secret()}`,
    secret(),
    agent,
    fingerprint
  ).first<{ subject: string; grant_id: string }>();
  if (!connection) {
    return reject();
  }
  if (payload.action === "delegate") {
    const grant = await sql(
      c,
      "SELECT subject,grant_id,expires FROM active_delegations WHERE agent=? AND fingerprint=? AND origin=?",
      agent,
      fingerprint,
      origin
    ).first<{ subject: string; grant_id: string; expires: number }>();
    if (!grant) {
      return reject();
    }
    return identityToken(
      c,
      grant.subject,
      `agent:origin:${origin}`,
      { act: { sub: connection.subject }, grant: grant.grant_id },
      grant.expires
    );
  }
  return identityToken(c, connection.subject, `agent:origin:${origin}`, {
    grant: connection.grant_id,
  });
});
