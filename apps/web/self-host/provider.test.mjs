import { strict as assert } from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { createPkceBundle } from "@hey-stranger/auth";
import { decodeJwt } from "jose";
import app from "../dist/node/worker.js";
import { openDatabase } from "./database.mjs";

test("only display names can be shared, with consent", async (t) => {
  const DB = openDatabase(":memory:");
  t.after(() => DB.close());
  const issuer = "https://id.example";
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const env = {
    DB,
    ISSUER: issuer,
    SIGNING_KEYS: JSON.stringify([privateKey.export({ format: "jwk" })]),
  };
  const digest = createHash("sha256").update("secret").digest("hex");
  DB.prepare("INSERT INTO accounts(id) VALUES('example')").run();
  DB.prepare(
    "INSERT INTO sessions VALUES(?,'example',unixepoch(),unixepoch()+600)"
  )
    .bind(digest)
    .run();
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
  assert.equal((await set("name", "River")).status, 200);
  const profile = await app.request(
    `${issuer}/api/me`,
    { headers: { Cookie: "__Host-hs-session=secret" } },
    env
  );
  assert.deepEqual(Object.keys(await profile.json()).sort(), [
    "agents",
    "apps",
    "name",
    "sessions",
  ]);
  async function issue(share) {
    const { verifier, challenge, state } = await createPkceBundle();
    const redirect = "https://app.example/auth/callback";
    const result = await post("authorize", {
      code_challenge: challenge,
      code_challenge_method: "S256",
      decision: "allow",
      redirect_uri: redirect,
      scope: "name",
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
    decodeJwt((await (await denied()).json()).id_token).name,
    undefined
  );
  const allowed = await issue({ name: "River" });
  const claims = decodeJwt((await (await allowed()).json()).id_token);
  assert.equal(claims.name, "River");
  const pending = await issue({ name: "River" });
  await set("name", "");
  assert.equal((await pending()).status, 400);
  const revoked = await issue({});
  await set("disconnect", "https://app.example");
  await issue({});
  assert.equal((await revoked()).status, 400);
});
