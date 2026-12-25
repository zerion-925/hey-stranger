import { expect, it } from "vitest";
import app from "../worker";

it("reports worker health without any service bindings", async () => {
  const response = await app.request("/api/health");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

it("keeps unknown API paths out of the SPA fallback", async () => {
  const response = await app.request(
    "https://example.org/api/items",
    {},
    { ISSUER: "https://example.org" }
  );
  expect(response.status).toBe(404);
});

it("rejects cross-origin authentication", async () => {
  const response = await app.request(
    "https://example.org/api/options",
    {
      headers: {
        "Content-Type": "application/json",
        Origin: "https://other.example",
      },
      method: "POST",
    },
    { ISSUER: "https://example.org" }
  );
  expect(response.status).toBe(400);
});

it.each(["null", "{", JSON.stringify({ purpose: "login", response: {} })])(
  "rejects malformed passkey payload %s",
  async (body) => {
    const response = await app.request(
      "https://example.org/api/finish",
      {
        body,
        headers: {
          "Content-Type": "application/json",
          Origin: "https://example.org",
        },
        method: "POST",
      },
      { ISSUER: "https://example.org" }
    );
    expect(response.status).toBe(400);
  }
);

it.each([
  "https://user@app.test/auth/callback",
  "https://app.test/auth/callback?next=/",
  "http://app.test/auth/callback",
  "https://app.test/elsewhere",
  "https://app.test/auth/callback#hash",
  "https://app.test/hey-stranger/callback?next=/",
  "https://app.test/hey-stranger/callback/",
  "https://app.test/hey-stranger/callback#hash",
  "https://app.test/a/../hey-stranger/callback",
  "https://user@app.test/hey-stranger/callback",
])("rejects unsafe redirects %s", async (redirect) => {
  const { callback } = await import("../server/authorization");
  expect(() => callback(redirect)).toThrow();
});

it.each([
  "/.well-known/openid-configuration",
  "/.well-known/openid-configuration/",
])(
  "bases %s on the configured issuer and rejects a different host",
  async (path) => {
    const env = { ISSUER: "https://self.example" };
    expect(
      (await app.request(`https://other.example${path}`, {}, env)).status
    ).toBe(400);
    const result = await app.request(env.ISSUER + path, {}, env);
    expect(await result.json()).toMatchObject({
      issuer: env.ISSUER,
      token_endpoint: `${env.ISSUER}/token`,
    });
  }
);

it("only offers the former service worker its retirement script on the hosted origin", async () => {
  const hosted = "https://hey-stranger.xyz";
  const other = "https://self.example";
  const request = (origin: string, issuer: string) =>
    app.request(
      `${origin}/sw.js`,
      {},
      {
        ASSETS: { fetch: () => new Response("// custom service worker") },
        ISSUER: issuer,
      }
    );
  expect(await (await request(other, other)).text()).toBe(
    "// custom service worker"
  );
  expect((await request(other, hosted)).status).toBe(404);
  const script = await request(hosted, hosted);
  expect(script.headers.get("Content-Type")).toContain("text/javascript");
  expect(script.headers.get("Cache-Control")).toBe("no-store");
  expect(await script.text()).toContain("registration.unregister()");
});

it("checks the client ID against the exact callback origin before redirecting", async () => {
  const issuer = "https://id.example";
  const authorize = (clientId: string) =>
    app.request(
      `${issuer}/api/authorize`,
      {
        body: JSON.stringify({
          client_id: clientId,
          code_challenge: "a".repeat(43),
          code_challenge_method: "S256",
          decision: "deny",
          redirect_uri: "https://app.example:8443/auth/callback",
          state: "s".repeat(32),
        }),
        headers: { "Content-Type": "application/json", Origin: issuer },
        method: "POST",
      },
      { ISSUER: issuer }
    );
  expect((await authorize("origin:https://app.example")).status).toBe(400);
  expect((await authorize("origin:https://app.example:8443")).status).toBe(200);
});
