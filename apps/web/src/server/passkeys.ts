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
  limit,
  now,
  reject,
  requireSession,
  secret,
  session,
  sql,
  writeCookie,
} from "./common";

import { keys, rotate } from "./recovery";
export const passkeys = new Hono<App>();
passkeys.route("/", keys);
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
  account: string | null,
  proof: string | null = null
) {
  const key = secret();
  await c.env.DB.batch([
    sql(c, "DELETE FROM challenges WHERE expires<=?", now()),
    sql(c, "DELETE FROM sessions WHERE expires<=?", now()),
    sql(
      c,
      "INSERT INTO challenges VALUES(?,?,?,?,?,?)",
      await hash(key),
      purpose,
      challenge,
      account,
      now() + 300,
      proof
    ),
  ]);
  writeCookie(c, "challenge", key, 300);
}
passkeys.post("/options", async (c) => {
  const { purpose, code } = (await c.req.json().catch(reject)) ?? {};
  if (purpose === "add" || purpose === "recover") {
    let proof: string, account: string;
    if (purpose === "add") {
      const s = await requireSession(c, true);
      ({ account } = s);
      proof = s.id;
    } else {
      await limit(
        c,
        `recovery:${c.req.header("cf-connecting-ip") ?? "local"}`,
        10
      );
      if (typeof code !== "string") {
        return reject();
      }
      proof = await hash(code.trim());
      account =
        (await sql(
          c,
          "UPDATE recovery SET used=1 WHERE hash=? AND used=0 RETURNING account",
          proof
        ).first<string>("account")) ?? reject();
    }
    const options = await registration(c, account);
    if (purpose === "add") {
      const rows = await sql(
        c,
        "SELECT id FROM passkeys WHERE account=?",
        account
      ).all<{ id: string }>();
      options.excludeCredentials = rows.results.map(({ id }) => ({
        id,
        type: "public-key",
      }));
    }
    await remember(c, purpose, options.challenge, account, proof);
    return c.json(options);
  }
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
  response: RegistrationResponseJSON,
  proof?: string,
  recover = false
) {
  const result = await verifyRegistrationResponse({
    ...expected(c, challenge),
    response,
  }).catch(reject);
  if (!result.verified) {
    return reject();
  }
  const { id, publicKey, counter } = result.registrationInfo.credential;
  // A concurrent reset or sign-out must fail the NOT NULL constraint and roll back the batch.
  const owner = recover
    ? "(SELECT account FROM recovery WHERE account=? AND hash=? AND used=1)"
    : "(SELECT account FROM sessions WHERE account=? AND id=? AND expires>unixepoch())";
  return sql(
    c,
    `INSERT INTO passkeys(id,account,public_key,counter) VALUES(?,${proof ? owner : "?"},?,?)`,
    id,
    account,
    ...(proof ? [proof] : []),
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
  ).first<{
    account: string | null;
    challenge: string;
    proof: string | null;
  }>();
  if (record === null) {
    return reject();
  }
  const token = secret();
  const id = await hash(token);
  const time = now();
  let codes: string[] | undefined;
  if (purpose === "add" && record.account && record.proof) {
    const current = await requireSession(c, true);
    if (current.id !== record.proof) {
      return reject();
    }
    await (
      await enroll(c, record.challenge, record.account, response, record.proof)
    ).run();
    return c.json({ ok: true });
  }
  if (["register", "recover"].includes(purpose) && record.account) {
    const { account } = record;
    const recovering = purpose === "recover";
    if (recovering && !record.proof) {
      return reject();
    }
    const next = await rotate(c, account);
    ({ codes } = next);
    const credential = await enroll(
      c,
      record.challenge,
      account,
      response,
      record.proof ?? undefined,
      recovering
    );
    await c.env.DB.batch([
      ...(recovering
        ? [
            sql(c, "DELETE FROM passkeys WHERE account=?", account),
            sql(c, "DELETE FROM sessions WHERE account=?", account),
            sql(c, "DELETE FROM challenges WHERE account=?", account),
            sql(c, "DELETE FROM verification WHERE account=?", account),
          ]
        : [sql(c, "INSERT INTO accounts(id) VALUES(?)", account)]),
      credential,
      ...next.statements,
      sql(
        c,
        "INSERT INTO sessions VALUES(?,?,?,?)",
        id,
        account,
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
  return c.json({ codes, ok: true });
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
