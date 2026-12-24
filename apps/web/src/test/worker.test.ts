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

it("bases discovery on the configured issuer and rejects a different host", async () => {
  const env = { ISSUER: "https://self.example" };
  const path = "/.well-known/openid-configuration";
  expect(
    (await app.request(`https://other.example${path}`, {}, env)).status
  ).toBe(400);
  const result = await app.request(env.ISSUER + path, {}, env);
  expect(await result.json()).toMatchObject({
    issuer: env.ISSUER,
    token_endpoint: `${env.ISSUER}/token`,
  });
});
