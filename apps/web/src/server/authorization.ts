import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  base64url,
  calculateJwkThumbprint,
  createLocalJWKSet,
  errors,
  exportJWK,
  generateKeyPair,
  importJWK,
  type JWK,
  jwtVerify,
  SignJWT,
} from "jose";
import { callbackOrigin } from "../callback";
import {
  type App,
  type Ctx,
  hash,
  now,
  reject,
  requireSession,
  secret,
  sql,
} from "./common";

import { discovery } from "./discovery";

const challengePattern = /^[A-Za-z0-9_-]{43}$/u;
const verifierPattern = /^[A-Za-z0-9._~-]{43,128}$/u;
export function callback(redirect: string, clientId?: unknown) {
  return callbackOrigin(redirect, clientId) ?? reject();
}
let local: Promise<JWK> | undefined;
async function signingKeys(c: Ctx) {
  let keys: JWK[];
  if (c.env.SIGNING_KEYS) {
    keys = JSON.parse(c.env.SIGNING_KEYS);
  } else if (c.env.ISSUER === "http://localhost:4173") {
    local ??= generateKeyPair("ES256", { extractable: true }).then((pair) =>
      exportJWK(pair.privateKey)
    );
    keys = [await local];
  } else {
    throw new Error("Configure SIGNING_KEYS");
  }
  const published = await Promise.all(
    keys.map(async (key): Promise<JWK> => {
      if (key.kty !== "EC" || key.crv !== "P-256" || !key.x || !key.y) {
        throw new Error("Invalid key");
      }
      return {
        alg: "ES256",
        crv: key.crv,
        kid: await calculateJwkThumbprint(key),
        kty: key.kty,
        use: "sig",
        x: key.x,
        y: key.y,
      };
    })
  );
  const [current] = keys;
  const kid = published[0]?.kid;
  if (!(current?.d && kid)) {
    throw new Error("Missing signing key");
  }
  return { current, jwks: { keys: published }, kid };
}
export const authorization = new Hono<App>();
authorization.post("/api/authorize", async (c) => {
  const {
    client_id: clientId,
    redirect_uri: redirect,
    state,
    code_challenge: challenge,
    code_challenge_method: method,
    decision,
    scope,
    share,
  } = await c.req.json().catch(reject);
  const origin = callback(redirect, clientId);
  if (
    typeof state !== "string" ||
    state.length < 16 ||
    state.length > 512 ||
    method !== "S256" ||
    typeof challenge !== "string" ||
    !challengePattern.test(challenge)
  ) {
    return reject();
  }
  const target = new URL(redirect);
  target.searchParams.set("state", state);
  if (decision === "deny") {
    target.searchParams.set("error", "access_denied");
    return c.json({ redirect: target.href });
  }
  const s = await requireSession(c);
  const name = String(scope).split(" ").includes("name")
    ? await sql(
        c,
        "SELECT name FROM accounts WHERE id=?",
        s.account
      ).first<string>("name")
    : null;
  if (decision === "allow") {
    await sql(
      c,
      "INSERT INTO connections(account,origin,subject,grant_id,share_name) SELECT ?,?,?,?,coalesce(name=?,0) FROM accounts WHERE id=? AND EXISTS(SELECT 1 FROM sessions WHERE id=?) ON CONFLICT(account,origin) DO UPDATE SET grant_id=coalesce(grant_id,excluded.grant_id),share_name=excluded.share_name",
      s.account,
      origin,
      secret(),
      secret(),
      share?.name === name ? name : null,
      s.account,
      s.id
    ).run();
  }
  const grant = await sql(
    c,
    "SELECT subject,grant_id,share_name FROM connections WHERE account=? AND origin=? AND grant_id IS NOT NULL",
    s.account,
    origin
  ).first<Code>();
  if (!grant || (decision !== "allow" && name && !grant.share_name)) {
    return c.json({ name, origin });
  }
  const code = secret();
  await c.env.DB.batch([
    sql(c, "DELETE FROM codes WHERE expires<=?", now()),
    sql(
      c,
      "INSERT INTO codes(hash,grant_id,session,subject,redirect,challenge,expires,share_name) VALUES(?,?,?,?,?,?,?,?)",
      await hash(code),
      grant.grant_id,
      s.id,
      grant.subject,
      redirect,
      challenge,
      now() + 120,
      name ? grant.share_name : 0
    ),
  ]);
  target.searchParams.set("code", code);
  return c.json({ redirect: target.href });
});

interface Code {
  grant_id: string;
  share_name: number;
  subject: string;
}
async function exchange(c: Ctx) {
  const body = await c.req.parseBody({ all: true });
  const { redirect_uri: redirect, code_verifier: verifier } = body;
  if (
    typeof redirect !== "string" ||
    typeof verifier !== "string" ||
    body.grant_type !== "authorization_code" ||
    !verifierPattern.test(verifier) ||
    typeof body.code !== "string"
  ) {
    return reject();
  }
  const origin = callback(redirect, body.client_id);
  const challenge = base64url.encode(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
    )
  );
  const consumed = await sql(
    c,
    "DELETE FROM codes WHERE hash=? AND redirect=? AND challenge=? AND expires>? RETURNING *",
    await hash(body.code),
    redirect,
    challenge,
    now()
  ).first<Code & { session: string }>();
  if (!consumed) {
    return reject();
  }
  const connection = await sql(
    c,
    "SELECT subject,grant_id,name,share_name FROM connections JOIN sessions USING(account) JOIN accounts ON accounts.id=connections.account WHERE subject=? AND origin=? AND grant_id IS NOT NULL AND sessions.id=? AND expires>?",
    consumed.subject,
    origin,
    consumed.session,
    now()
  ).first<Code & { name: string | null }>();
  if (!connection || connection.grant_id !== consumed.grant_id) {
    return reject();
  }
  return identityToken(c, `human:${connection.subject}`, `origin:${origin}`, {
    grant: connection.grant_id,
    ...(connection.name && connection.share_name && consumed.share_name
      ? { name: connection.name }
      : {}),
  });
}
export async function identityToken(
  c: Ctx,
  subject: string,
  audience: string,
  claims: { grant: string; name?: string; act?: { sub: string } },
  expires = now() + 300
) {
  const { current, kid } = await signingKeys(c);
  const issued = now();
  const expiry = Math.min(issued + 300, expires);
  if (expiry <= issued) {
    return reject();
  }
  const token = await new SignJWT(claims)
    .setProtectedHeader({ alg: "ES256", kid })
    .setIssuer(c.env.ISSUER)
    .setSubject(subject)
    .setAudience(audience)
    .setIssuedAt(issued)
    .setExpirationTime(expiry)
    .setJti(secret())
    .sign(await importJWK(current, "ES256"));
  return c.json({
    expires_in: expiry - issued,
    id_token: token,
    ...(audience.startsWith("origin:") ? { token_type: "Bearer" } : {}),
  });
}
const discoveryPath = "/.well-known/openid-configuration";
const discoveryRoutes = [discoveryPath, `${discoveryPath}/`];
for (const route of [
  ...discoveryRoutes,
  "/token",
  "/.well-known/jwks.json",
  "/session/check",
]) {
  authorization.use(
    route,
    cors({
      allowHeaders: ["Authorization", "Content-Type"],
      allowMethods: ["POST", "GET", "OPTIONS"],
      origin: "*",
    })
  );
  authorization.use(route, async (c, next) => {
    c.header("Cache-Control", "no-store");
    if (new URL(c.req.url).origin !== c.env.ISSUER) {
      return reject();
    }
    await next();
  });
}
authorization.on("GET", discoveryRoutes, (c) =>
  c.json(discovery(c.env.ISSUER))
);
authorization.get("/.well-known/jwks.json", async (c) =>
  c.json((await signingKeys(c)).jwks)
);
authorization.post("/token", exchange);
authorization.post("/session/check", async (c) => {
  const origin = c.req.header("origin");
  const auth = c.req.header("authorization");
  if (!(auth?.startsWith("Bearer ") && origin)) {
    return reject();
  }
  const { jwks } = await signingKeys(c);
  const claims = await jwtVerify(auth.slice(7), createLocalJWKSet(jwks), {
    algorithms: ["ES256"],
    audience: [`origin:${origin}`, `agent:origin:${origin}`],
    issuer: c.env.ISSUER,
  }).catch((error: unknown) => {
    if (error instanceof errors.JWTExpired) {
      return "expired" as const;
    }
    if (error instanceof errors.JOSEError) {
      return "invalid_token" as const;
    }
    throw error;
  });
  if (typeof claims === "string") {
    return c.json({ reason: claims, status: "login_required" }, 401);
  }
  const { payload } = claims;
  if (
    payload &&
    typeof payload.sub === "string" &&
    typeof payload.grant === "string"
  ) {
    const active = await approval(
      c,
      origin,
      payload.aud,
      payload.sub,
      payload.grant,
      payload.act
    );
    if (active) {
      return c.json({ status: "active" });
    }
  }
  return c.json({ reason: "revoked", status: "login_required" }, 401);
});

function approval(
  c: Ctx,
  origin: string,
  audience: unknown,
  subject: string,
  grant: string,
  actor: unknown
) {
  if (
    audience === `origin:${origin}` &&
    subject.startsWith("human:") &&
    actor === undefined
  ) {
    return sql(
      c,
      "SELECT 1 FROM connections WHERE subject=? AND origin=? AND grant_id=?",
      subject.slice("human:".length),
      origin,
      grant
    ).first();
  }
  if (audience !== `agent:origin:${origin}`) {
    return null;
  }
  if (actor === undefined) {
    return sql(
      c,
      "SELECT 1 FROM agent_apps p JOIN agents a ON a.id=p.agent WHERE p.subject=? AND p.origin=? AND p.grant_id=? AND a.disabled=0",
      subject,
      origin,
      grant
    ).first();
  }
  if (
    actor &&
    typeof actor === "object" &&
    "sub" in actor &&
    typeof actor.sub === "string"
  ) {
    return sql(
      c,
      "SELECT 1 FROM active_delegations WHERE subject=? AND actor=? AND origin=? AND grant_id=?",
      subject,
      actor.sub,
      origin,
      grant
    ).first();
  }
  return null;
}
