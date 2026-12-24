import { strict as assert } from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { createPkceBundle } from "@hey-stranger/auth";
import { decodeJwt } from "jose";
import {
  createAgent,
  generateAgentKey,
} from "../../../skills/hey-stranger/scripts/agent.mjs";
import app from "../dist/node/worker.js";
import { setClientIP } from "./client-ip.mjs";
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
  DB.prepare(
    "INSERT INTO accounts(id,username) VALUES('example','private-user')"
  ).run();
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
  DB.prepare("UPDATE sessions SET created=unixepoch()-301").run();
  const stale = await set("name", "No");
  assert.equal(stale.status, 428);
  assert.equal(stale.headers.get("X-HS-Session"), digest);
  assert.equal(DB.prepare("SELECT name FROM accounts").first("name"), null);
  DB.prepare("UPDATE sessions SET created=unixepoch()").run();
  assert.equal((await set("name", "River")).status, 200);
  const profile = await app.request(
    `${issuer}/api/me`,
    { headers: { Cookie: "__Host-hs-session=secret" } },
    env
  );
  assert.deepEqual(Object.keys(await profile.json()).sort(), [
    "agents",
    "apps",
    "delegations",
    "keys",
    "name",
    "sessions",
    "username",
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

test("approval is restricted to the owner and delegation expiry caps token expiry", async (t) => {
  const DB = openDatabase(":memory:");
  t.after(() => DB.close());
  const issuer = "https://id.example";
  const origin = "https://app.example";
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const env = {
    DB,
    ISSUER: issuer,
    SIGNING_KEYS: JSON.stringify([privateKey.export({ format: "jwk" })]),
  };
  t.mock.method(globalThis, "fetch", (input, init) =>
    app.request(input, init, env)
  );
  const agent = createAgent(issuer, generateAgentKey());
  const { fingerprint } = await agent.register("Test");
  DB.prepare(
    "INSERT INTO accounts(id,username) VALUES('owner','owner'),('other','other')"
  ).run();
  DB.prepare("UPDATE agents SET owner='owner'").run();
  const id = DB.prepare("SELECT id FROM agents").first("id");
  DB.prepare(
    "INSERT INTO connections(account,origin,subject,grant_id) VALUES('owner',?,'abc','active')"
  )
    .bind(origin)
    .run();
  const session = createHash("sha256").update("cookie").digest("hex");
  DB.prepare(
    "INSERT INTO sessions VALUES(?,'other',unixepoch(),unixepoch()+600)"
  )
    .bind(session)
    .run();
  const approve = (hours) =>
    app.request(
      `${issuer}/api/delegation`,
      {
        body: JSON.stringify({
          action: "approve",
          fingerprint,
          hours,
          id,
          origin,
        }),
        headers: {
          "Content-Type": "application/json",
          Cookie: "__Host-hs-session=cookie",
          Origin: issuer,
        },
        method: "POST",
      },
      env
    );
  assert.equal((await approve(1)).status, 400);
  DB.prepare("UPDATE sessions SET account='owner'").run();
  assert.equal((await approve(-1)).status, 400);
  assert.equal((await approve(1)).status, 200);
  const until = Math.floor(Date.now() / 1000) + 30;
  DB.prepare("UPDATE delegations SET expires=?").bind(until).run();
  const token = await agent.actForOwner(origin);
  assert.equal(decodeJwt(token).exp, until);
  DB.prepare("UPDATE delegations SET expires=unixepoch()").run();
  await assert.rejects(agent.actForOwner(origin));
  const active = await app.request(
    `${issuer}/session/check`,
    {
      headers: { Authorization: `Bearer ${token}`, Origin: origin },
      method: "POST",
    },
    env
  );
  assert.equal(active.status, 401);
  assert.equal((await approve(1)).status, 200);
  DB.prepare("UPDATE agents SET disabled=1").run();
  assert.equal(DB.prepare("SELECT 1 FROM delegations").first(), null);
});

test("username lookup shares a budget for existing and new names without blocking passkeys", async (t) => {
  const DB = openDatabase(":memory:");
  t.after(() => DB.close());
  const issuer = "http://localhost:4173";
  DB.prepare(
    "INSERT INTO accounts(id,username) VALUES('person','river')"
  ).run();
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const options = (username, ip = "192.0.2.1", purpose = "login") => {
    const req = new Request(`${issuer}/api/options`, {
      body: JSON.stringify({ purpose, username }),
      headers: {
        "Content-Type": "application/json",
        "cf-connecting-ip": "192.0.2.222",
        Origin: issuer,
        "X-Real-IP": ip,
      },
      method: "POST",
    });
    setClientIP(req, "127.0.0.1", true);
    return app.fetch(req, { DB, ISSUER: issuer });
  };
  assert.equal((await options("riv", undefined, "register")).status, 400);
  await Promise.all(
    ["a", "a b", "@who", "a".repeat(33), true, {}].map(async (invalid) => {
      assert.equal((await options(invalid)).status, 400);
    })
  );
  await Promise.all(
    Array.from({ length: 30 }, async (_, n) => {
      const taken = n % 2 === 0;
      const r = await options(taken ? "RiVer" : `new-${n}`);
      assert.equal(r.status, 200);
      const body = await r.json();
      if (taken) {
        assert.equal(body.user, undefined);
        assert.equal(body.allowCredentials?.length ?? 0, 0);
      } else {
        assert.equal(body.user.name, `new-${n}`);
      }
    })
  );
  await Promise.all(
    ["river", "new-name"].map(async (name) => {
      const blocked = await options(name);
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
    })
  );
  assert.equal((await options(undefined)).status, 200);
  assert.equal((await options("river", "192.0.2.2")).status, 200);
  Date.now.mock.mockImplementation(() => now + 901_000);
  assert.equal((await options("river")).status, 200);
  assert.equal(DB.prepare("SELECT count(*) AS n FROM accounts").first("n"), 1);
});

test("the Node adapter ignores untrusted or ambiguous client addresses", () => {
  const request = new Request("https://id.example", {
    headers: { "cf-connecting-ip": "192.0.2.2", "x-real-ip": "192.0.2.3" },
  });
  setClientIP(request, "127.0.0.1", false);
  assert.equal(request.headers.get("cf-connecting-ip"), "127.0.0.1");
  request.headers.set("x-real-ip", "192.0.2.4, 192.0.2.5");
  setClientIP(request, "127.0.0.1", true);
  assert.equal(request.headers.get("cf-connecting-ip"), "127.0.0.1");
});
