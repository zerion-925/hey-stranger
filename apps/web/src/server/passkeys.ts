import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { Hono } from "hono";
import {
  type App,
  type Ctx,
  cookie,
  hash,
  now,
  reject,
  secret,
  session,
  sql,
  writeCookie,
} from "./common";

export const passkeys = new Hono<App>();
const lifetime = 30 * 86_400;
function registration(c: Ctx, account: string) {
  return generateRegistrationOptions({
    attestationType: "none",
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
    rpID: new URL(c.env.ISSUER).hostname,
    rpName: "hey stranger",
    userID: new TextEncoder().encode(account),
    userName: `Stranger ${account.slice(0, 8)}`,
  });
}
async function remember(
  c: Ctx,
  purpose: string,
  challenge: string,
  account: string | null
) {
  const key = secret();
  await c.env.DB.batch([
    sql(c, "DELETE FROM challenges WHERE expires<=?", now()),
    sql(c, "DELETE FROM sessions WHERE expires<=?", now()),
    sql(
      c,
      "INSERT INTO challenges VALUES(?,?,?,?,?)",
      await hash(key),
      purpose,
      challenge,
      account,
      now() + 300
    ),
  ]);
  writeCookie(c, "challenge", key, 300);
}
passkeys.post("/options", async (c) => {
  const purpose = (await c.req.json().catch(reject))?.purpose;
  if (purpose !== "register" && purpose !== "login") {
    return reject();
  }
  const account = purpose === "register" ? crypto.randomUUID() : null;
  const options = account
    ? await registration(c, account)
    : await generateAuthenticationOptions({
        rpID: new URL(c.env.ISSUER).hostname,
        userVerification: "required",
      });
  await remember(c, purpose, options.challenge, account);
  return c.json(options);
});
function expected(c: Ctx, challenge: string) {
  return {
    expectedChallenge: challenge,
    expectedOrigin: c.env.ISSUER,
    expectedRPID: new URL(c.env.ISSUER).hostname,
    requireUserVerification: true,
  };
}
async function enroll(
  c: Ctx,
  challenge: string,
  account: string,
  response: RegistrationResponseJSON
) {
  const result = await verifyRegistrationResponse({
    ...expected(c, challenge),
    response,
  }).catch(reject);
  if (!result.verified) {
    return reject();
  }
  const { id, publicKey, counter } = result.registrationInfo.credential;
  return sql(
    c,
    "INSERT INTO passkeys(id,account,public_key,counter) VALUES(?,?,?,?)",
    id,
    account,
    isoBase64URL.fromBuffer(publicKey),
    counter
  );
}
async function authenticate(
  c: Ctx,
  challenge: string,
  response: AuthenticationResponseJSON
) {
  const key = await sql(
    c,
    "SELECT * FROM passkeys WHERE id=?",
    response.id
  ).first<{ account: string; counter: number; public_key: string }>();
  if (
    !key ||
    response.response.userHandle !== isoBase64URL.fromUTF8String(key.account)
  ) {
    return reject();
  }
  const result = await verifyAuthenticationResponse({
    ...expected(c, challenge),
    credential: {
      counter: key.counter,
      id: response.id,
      publicKey: isoBase64URL.toBuffer(key.public_key),
    },
    response,
  }).catch(reject);
  if (!result.verified) {
    return reject();
  }
  return {
    account: key.account,
    counter: result.authenticationInfo.newCounter,
  };
}
passkeys.post("/finish", async (c) => {
  const { purpose, response } = (await c.req.json().catch(reject)) ?? {};
  if (
    typeof purpose !== "string" ||
    typeof response?.id !== "string" ||
    !response.id ||
    !response.response
  ) {
    return reject();
  }
  const record = await sql(
    c,
    "DELETE FROM challenges WHERE id=? AND purpose=? AND expires>? RETURNING *",
    await hash(cookie(c, "challenge")),
    purpose,
    now()
  ).first<{ account: string | null; challenge: string }>();
  if (!record) {
    return reject();
  }
  const token = secret();
  const id = await hash(token);
  const time = now();
  if (purpose === "register" && record.account) {
    await c.env.DB.batch([
      sql(c, "INSERT INTO accounts VALUES(?)", record.account),
      await enroll(c, record.challenge, record.account, response),
      sql(
        c,
        "INSERT INTO sessions VALUES(?,?,?,?)",
        id,
        record.account,
        time,
        time + lifetime
      ),
    ]);
  } else if (purpose === "login") {
    const { account, counter } = await authenticate(
      c,
      record.challenge,
      response
    );
    const result = await c.env.DB.batch([
      sql(
        c,
        "UPDATE passkeys SET counter=? WHERE id=? AND account=? AND (counter<? OR counter=0)",
        counter,
        response.id,
        account,
        counter
      ),
      sql(
        c,
        "INSERT INTO sessions SELECT ?,account,?,? FROM passkeys WHERE id=? AND account=? AND changes()=1",
        id,
        time,
        time + lifetime,
        response.id,
        account
      ),
    ]);
    if (!result[1]?.meta.changes) {
      return reject();
    }
  } else {
    return reject();
  }
  writeCookie(c, "session", token, lifetime);
  return c.json({ ok: true });
});
passkeys.get("/session", async (c) => c.json({ active: !!(await session(c)) }));
passkeys.post("/logout", async (c) => {
  await sql(
    c,
    "DELETE FROM sessions WHERE id=?",
    await hash(cookie(c, "session"))
  ).run();
  writeCookie(c, "session", "", 0);
  return c.json({ ok: true });
});
