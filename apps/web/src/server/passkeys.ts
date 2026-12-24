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
function registration(c: Ctx, account: string, username: string) {
  return generateRegistrationOptions({
    attestationType: "none",
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
    rpID: new URL(c.env.ISSUER).hostname,
    rpName: "hey stranger",
    userDisplayName: username,
    userID: new TextEncoder().encode(account),
    userName: username,
  });
}
async function remember(
  c: Ctx,
  purpose: string,
  challenge: string,
  account: string | null,
  proof: string | null = null,
  username: string | null = null
) {
  const key = secret();
  await c.env.DB.batch([
    sql(c, "DELETE FROM challenges WHERE expires<=?", now()),
    sql(c, "DELETE FROM sessions WHERE expires<=?", now()),
    sql(
      c,
      "INSERT INTO challenges(id,purpose,challenge,account,expires,proof,username) VALUES(?,?,?,?,?,?,?)",
      await hash(key),
      purpose,
      challenge,
      account,
      now() + 300,
      proof,
      username
    ),
  ]);
  writeCookie(c, challengeCookie(purpose), key, 300);
}
// Conditional WebAuthn can still be starting when the user submits the form.
function challengeCookie(purpose: string) {
  return purpose === "autofill" ? "autofill" : "challenge";
}
async function replacementOptions(
  c: Ctx,
  purpose: "add" | "recover",
  code: unknown
) {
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
  const name = await sql(
    c,
    "SELECT username FROM accounts WHERE id=?",
    account
  ).first<string>("username");
  if (!name) {
    return reject();
  }
  const options = await registration(c, account, name);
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

const usernamePattern = /^[a-z0-9_-]{3,32}$/u;
passkeys.post("/options", async (c) => {
  const { purpose, code, username } = (await c.req.json().catch(reject)) ?? {};
  if (purpose === "add" || purpose === "recover") {
    return replacementOptions(c, purpose, code);
  }
  if (purpose === "reauth") {
    const current = await requireSession(c);
    const options = await generateAuthenticationOptions({
      rpID: new URL(c.env.ISSUER).hostname,
      userVerification: "required",
    });
    await remember(c, purpose, options.challenge, current.account, current.id);
    return c.json(options);
  }
  if (purpose !== "login" && purpose !== "autofill" && purpose !== "claim") {
    return reject();
  }
  let account: string | null = null;
  if (username !== undefined) {
    if (purpose !== "login" || typeof username !== "string") {
      return reject();
    }
    const name = username.trim().toLowerCase();
    if (!usernamePattern.test(name)) {
      return reject();
    }
    await limit(
      c,
      `username:${c.req.header("cf-connecting-ip") ?? "local"}`,
      30
    );
    account = await sql(
      c,
      "SELECT id FROM accounts WHERE username=?",
      name
    ).first<string>("id");
    if (!account) {
      const id = crypto.randomUUID();
      const options = await registration(c, id, name);
      await remember(c, "register", options.challenge, id, null, name);
      return c.json(options);
    }
  }
  // Never return credential IDs for a username. Check the chosen passkey on finish.
  const options = await generateAuthenticationOptions({
    rpID: new URL(c.env.ISSUER).hostname,
    userVerification: "required",
  });
  const claimHash = purpose === "claim" ? await pendingClaim(c, code) : null;
  await remember(c, purpose, options.challenge, account, claimHash);
  return c.json(options);
});
async function pendingClaim(c: Ctx, code: unknown) {
  if (typeof code !== "string") {
    return reject();
  }
  const digest = await hash(code);
  const found = await sql(
    c,
    "SELECT 1 FROM agents WHERE claim_hash=? AND claim_expires>? AND owner IS NULL",
    digest,
    now()
  ).first();
  return found ? digest : reject();
}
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
  recover = false,
  label = "Passkey"
) {
  if (typeof label !== "string" || label.length > 50) {
    return reject();
  }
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
    `INSERT INTO passkeys(id,account,public_key,counter,label,created) VALUES(?,${proof ? owner : "?"},?,?,?,unixepoch())`,
    id,
    account,
    ...(proof ? [proof] : []),
    isoBase64URL.fromBuffer(publicKey),
    counter,
    label.trim() || "Passkey"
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
async function finishLogin(
  c: Ctx,
  challenge: string,
  response: AuthenticationResponseJSON,
  id: string,
  time: number,
  claimHash: string | null,
  expectedAccount: string | null,
  reauth = false
) {
  const { account, counter } = await authenticate(c, challenge, response);
  if (expectedAccount && expectedAccount !== account) {
    return reject();
  }
  const result = await c.env.DB.batch([
    sql(
      c,
      "UPDATE passkeys SET counter=? WHERE id=? AND account=? AND (counter<? OR counter=0)",
      counter,
      response.id,
      account,
      counter
    ),
    ...(claimHash
      ? [
          sql(
            c,
            "UPDATE agents SET owner=?,claim_hash=NULL,claim_expires=NULL WHERE claim_hash=? AND claim_expires>unixepoch() AND owner IS NULL AND changes()=1",
            account,
            claimHash
          ),
        ]
      : []),
    ...(reauth
      ? []
      : [
          sql(
            c,
            "INSERT INTO sessions SELECT ?,account,?,? FROM passkeys WHERE id=? AND account=? AND changes()=1",
            id,
            time,
            time + lifetime,
            response.id,
            account
          ),
        ]),
    sql(
      c,
      `INSERT INTO session_proofs(session,credential,verified)
      SELECT id,?,? FROM sessions WHERE id=? AND account=? AND expires>unixepoch() AND changes()=1
      ON CONFLICT(session) DO UPDATE SET credential=excluded.credential,verified=excluded.verified`,
      response.id,
      time,
      id,
      account
    ),
  ]);
  if (!result.at(-1)?.meta.changes) {
    return reject();
  }
}
interface Challenge {
  account: string | null;
  challenge: string;
  proof: string | null;
  username: string | null;
}

async function finishEnrollment(
  c: Ctx,
  record: Challenge,
  response: RegistrationResponseJSON,
  recovering: boolean,
  id: string,
  time: number
) {
  const { account, username } = record;
  if (!account || (recovering ? !record.proof : !username)) {
    return reject();
  }
  const next = await rotate(c, account);
  const credential = await enroll(
    c,
    record.challenge,
    account,
    response,
    record.proof ?? undefined,
    recovering
  );
  try {
    await c.env.DB.batch([
      ...(recovering
        ? [
            sql(
              c,
              "DELETE FROM delegations WHERE agent IN (SELECT id FROM agents WHERE owner=?)",
              account
            ),
            sql(c, "DELETE FROM passkeys WHERE account=?", account),
            sql(c, "DELETE FROM sessions WHERE account=?", account),
            sql(c, "DELETE FROM challenges WHERE account=?", account),
          ]
        : [
            sql(
              c,
              "INSERT INTO accounts(id,username) VALUES(?,?)",
              account,
              username
            ),
          ]),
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
      sql(
        c,
        "INSERT INTO session_proofs(session,credential,verified) VALUES(?,?,?)",
        id,
        response.id,
        time
      ),
    ]);
  } catch (error) {
    // A second browser can register the same name during the passkey prompt.
    if (
      !recovering &&
      (await sql(
        c,
        "SELECT 1 FROM accounts WHERE username=?",
        username
      ).first())
    ) {
      return null;
    }
    throw error;
  }
  return next.codes;
}

async function confirmSession(
  c: Ctx,
  record: Challenge,
  response: AuthenticationResponseJSON
) {
  const current = await requireSession(c);
  if (record.proof !== current.id || record.account !== current.account) {
    return reject();
  }
  await finishLogin(
    c,
    record.challenge,
    response,
    current.id,
    now(),
    null,
    current.account,
    true
  );
  return c.json({ ok: true });
}
passkeys.post("/finish", async (c) => {
  const { purpose, response, label } = (await c.req.json().catch(reject)) ?? {};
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
    await hash(cookie(c, challengeCookie(purpose))),
    purpose,
    now()
  ).first<Challenge>();
  if (record === null) {
    return reject();
  }
  if (purpose === "reauth") {
    return confirmSession(c, record, response);
  }
  const token = secret();
  const id = await hash(token);
  const time = now();
  let codes: string[] | null = null;
  if (purpose === "add" && record.account && record.proof) {
    const current = await requireSession(c);
    if (current.verified < now() - 300 || current.id !== record.proof) {
      return reject();
    }
    await (
      await enroll(
        c,
        record.challenge,
        record.account,
        response,
        record.proof,
        false,
        label
      )
    ).run();
    return c.json({ ok: true });
  }
  if (purpose === "register" || purpose === "recover") {
    codes = await finishEnrollment(
      c,
      record,
      response,
      purpose === "recover",
      id,
      time
    );
    if (!codes) {
      return c.json({ error: "Username taken" }, 409);
    }
  } else if (
    purpose === "login" ||
    purpose === "autofill" ||
    (purpose === "claim" && record.proof)
  ) {
    await finishLogin(
      c,
      record.challenge,
      response,
      id,
      time,
      record.proof,
      record.account
    );
  } else {
    return reject();
  }
  writeCookie(c, "session", token, lifetime);
  return c.json({ codes: codes ?? undefined, ok: true });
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
