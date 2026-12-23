import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  base64url,
  calculateJwkThumbprint,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  importJWK,
  type JWK,
  jwtVerify,
  SignJWT,
} from "jose";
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

const challengePattern = /^[A-Za-z0-9_-]{43}$/u;
const verifierPattern = /^[A-Za-z0-9._~-]{43,128}$/u;
export function callback(redirect: string) {
  if (typeof redirect !== "string" || !URL.canParse(redirect)) {
    return reject();
  }
  const url = new URL(redirect);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) {
    return reject();
  }
  if (redirect !== `${url.origin}/auth/callback`) {
    return reject();
  }
  return url.origin;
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
  const s = await requireSession(c);
  const {
    redirect_uri: redirect,
    state,
    code_challenge: challenge,
    code_challenge_method: method,
    decision,
    scope,
    share,
  } = await c.req.json().catch(reject);
  const origin = callback(redirect);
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
  const profile =
    (await sql(
      c,
      "SELECT name,email FROM accounts WHERE id=?",
      s.account
    ).first<{ name: string | null; email: string | null }>()) ?? reject();
  const fields = String(scope).split(" ");
  const name = fields.includes("name") ? profile.name : null;
  const email = fields.includes("email") ? profile.email : null;
  if (decision === "allow") {
    await sql(
      c,
      "INSERT INTO connections(account,origin,subject,grant_id,share_name,share_email) SELECT ?,?,?,?,coalesce(name=?,0),coalesce(email=?,0) FROM accounts WHERE id=? AND EXISTS(SELECT 1 FROM sessions WHERE id=?) ON CONFLICT(account,origin) DO UPDATE SET grant_id=coalesce(grant_id,excluded.grant_id),share_name=excluded.share_name,share_email=excluded.share_email",
      s.account,
      origin,
      secret(),
      secret(),
      share?.name === name ? name : null,
      share?.email === email ? email : null,
      s.account,
      s.id
    ).run();
  }
  const grant = await sql(
    c,
    "SELECT * FROM connections WHERE account=? AND origin=? AND grant_id IS NOT NULL",
    s.account,
    origin
  ).first<Code>();
  if (
    !grant ||
    (decision !== "allow" &&
      ((name && !grant.share_name) || (email && !grant.share_email)))
  ) {
    return c.json({ email, name, origin });
  }
  const code = secret();
  await c.env.DB.batch([
    sql(c, "DELETE FROM codes WHERE expires<=?", now()),
    sql(
      c,
      "INSERT INTO codes VALUES(?,?,?,?,?,?,?,?,?)",
      await hash(code),
      grant.grant_id,
      s.id,
      grant.subject,
      redirect,
      challenge,
      now() + 120,
      name ? grant.share_name : 0,
      email ? grant.share_email : 0
    ),
  ]);
  target.searchParams.set("code", code);
  return c.json({ redirect: target.href });
});

interface Code {
  grant_id: string;
  share_email: number;
  share_name: number;
  subject: string;
}
async function exchange(c: Ctx) {
  const body = await c.req.parseBody();
  const redirect = String(body.redirect_uri);
  const origin = callback(redirect);
  const verifier = String(body.code_verifier);
  if (
    body.grant_type !== "authorization_code" ||
    !verifierPattern.test(verifier) ||
    typeof body.code !== "string"
  ) {
    return reject();
  }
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
    "SELECT subject,grant_id,name,email,share_name,share_email FROM connections JOIN sessions USING(account) JOIN accounts ON accounts.id=connections.account WHERE subject=? AND origin=? AND grant_id IS NOT NULL AND sessions.id=? AND expires>?",
    consumed.subject,
    origin,
    consumed.session,
    now()
  ).first<Code & { name: string | null; email: string | null }>();
  if (!connection || connection.grant_id !== consumed.grant_id) {
    return reject();
  }
  const { current, kid } = await signingKeys(c);
  const token = await new SignJWT({
    grant: connection.grant_id,
    ...(connection.name && connection.share_name && consumed.share_name
      ? { name: connection.name }
      : {}),
    ...(connection.email && connection.share_email && consumed.share_email
      ? { email: connection.email, email_verified: true }
      : {}),
  })
    .setProtectedHeader({ alg: "ES256", kid })
    .setIssuer(c.env.ISSUER)
    .setSubject(connection.subject)
    .setAudience(`origin:${origin}`)
    .setIssuedAt()
    .setExpirationTime("5m")
    .setJti(secret())
    .sign(await importJWK(current, "ES256"));
  return c.json({ expires_in: 300, id_token: token });
}
for (const route of ["/token", "/.well-known/jwks.json", "/session/check"]) {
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
    audience: `origin:${origin}`,
    issuer: c.env.ISSUER,
  }).catch(() => null);
  if (
    claims &&
    (await sql(
      c,
      "SELECT 1 FROM connections WHERE subject=? AND origin=? AND grant_id=?",
      String(claims.payload.sub),
      origin,
      String(claims.payload.grant)
    ).first())
  ) {
    return c.json({ status: "active" });
  }
  return c.json({ status: "login_required" }, 401);
});
