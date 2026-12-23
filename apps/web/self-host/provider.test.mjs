import { strict as assert } from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { createPkceBundle } from "@hey-stranger/auth";
import { decodeJwt } from "jose";
import app from "../dist/node/worker.js";
import { openDatabase } from "./database.mjs";

test("verified email requires consent and is invalidated on removal", async (t) => {
  const DB = openDatabase(":memory:");
  t.after(() => DB.close());
  const issuer = "https://id.example";
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const env = {
    DB,
    ISSUER: issuer,
    MAIL_ENDPOINT: "https://mail.example",
    MAIL_TOKEN: "test",
    SIGNING_KEYS: JSON.stringify([privateKey.export({ format: "jwk" })]),
  };
  const address = "test@example.org";
  const digest = createHash("sha256").update("secret").digest("hex");
  DB.prepare("INSERT INTO accounts(id) VALUES('example')").run();
  DB.prepare(
    "INSERT INTO sessions VALUES(?,'example',unixepoch(),unixepoch()+600)"
  )
    .bind(digest)
    .run();
  let token;
  t.mock.method(globalThis, "fetch", (url, options) => {
    assert.equal(url, env.MAIL_ENDPOINT);
    const mail = JSON.parse(options.body);
    assert.equal(mail.to, address);
    token = new URLSearchParams(new URL(mail.url).hash.slice(1)).get("verify");
    return Promise.resolve(new Response(null, { status: 204 }));
  });
  function post(path, data) {
    return app.request(
      `${issuer}/api/${path}`,
      {
        body: JSON.stringify(data),
        headers: {
          "Content-Type": "application/json",
          Cookie: "__Host-hs-session=secret",
          Origin: issuer,
        },
        method: "POST",
      },
      env
    );
  }
  const set = (action, value) => post("me", { action, value });
  assert.equal((await set("email", address)).status, 200);
  assert.equal(DB.prepare("SELECT email FROM accounts").first("email"), null);
  assert.ok(token);
  assert.equal((await set("verify", token)).status, 200);
  assert.equal((await set("verify", token)).status, 400);
  async function issue(share) {
    const { verifier, challenge, state } = await createPkceBundle();
    const redirect = "https://app.example/auth/callback";
    const result = await post("authorize", {
      code_challenge: challenge,
      code_challenge_method: "S256",
      decision: "allow",
      redirect_uri: redirect,
      scope: "email",
      share,
      state,
    });
    const code = new URL((await result.json()).redirect).searchParams.get(
      "code"
    );
    return () =>
      app.request(
        `${issuer}/token`,
        {
          body: new URLSearchParams({
            code,
            code_verifier: verifier,
            grant_type: "authorization_code",
            redirect_uri: redirect,
          }),
          method: "POST",
        },
        env
      );
  }
  const denied = await issue({});
  assert.equal(
    decodeJwt((await (await denied()).json()).id_token).email,
    undefined
  );
  const allowed = await issue({ email: address });
  const claims = decodeJwt((await (await allowed()).json()).id_token);
  assert.equal(claims.email, address);
  assert.equal(claims.email_verified, true);
  const pending = await issue({ email: address });
  await set("email", "");
  assert.equal((await pending()).status, 400);
  const revoked = await issue({});
  await set("disconnect", "https://app.example");
  await issue({});
  assert.equal((await revoked()).status, 400);
});
