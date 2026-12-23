import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createLocalJWKSet, jwtVerify } from "jose";

test("origin-bound consent, code exchange and stable pairwise IDs", async ({
  page,
}) => {
  const client = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      automaticPresenceSimulation: true,
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      protocol: "ctap2",
      transport: "internal",
    },
  });
  await page.goto("/");
  await page.getByText("Create an account").click();
  await page.getByText("I saved my codes").click();
  const issuer = new URL(page.url()).origin;
  await page.route("https://*.example/auth/callback**", (route) =>
    route.fulfill({ body: "ok" })
  );
  async function authorize(origin: string, allow: boolean) {
    const verifier = randomBytes(32).toString("base64url");
    const redirect = `${origin}/auth/callback`;
    const state = randomBytes(16).toString("hex");
    const params = new URLSearchParams({
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      redirect_uri: redirect,
      state,
    });
    await page.goto(`${issuer}/authorize?${params}`);
    if (allow) {
      await page.getByText("Allow", { exact: true }).click();
    }
    await page.waitForURL(`${redirect}**`, { timeout: 5000 });
    const query = new URL(page.url()).searchParams;
    expect(query.get("state")).toBe(state);
    const exchange = (v: string) =>
      page.request.post(`${issuer}/token`, {
        form: {
          code: query.get("code") ?? "",
          code_verifier: v,
          grant_type: "authorization_code",
          redirect_uri: redirect,
        },
      });
    expect((await exchange("x".repeat(43))).ok()).toBe(false);
    const token = await (await exchange(verifier)).json();
    expect((await exchange(verifier)).ok()).toBe(false);
    const jwks = await (
      await page.request.get(`${issuer}/.well-known/jwks.json`)
    ).json();
    expect(jwks.keys[0].d).toBeUndefined();
    const { payload } = await jwtVerify(
      token.id_token,
      createLocalJWKSet(jwks),
      { audience: `origin:${origin}`, issuer }
    );
    const check = await page.request.post(`${issuer}/session/check`, {
      headers: { Authorization: `Bearer ${token.id_token}`, Origin: origin },
    });
    expect(check.status()).toBe(200);
    return payload.sub;
  }
  const a = await authorize("https://a.example", true);
  expect(await authorize("https://a.example", false)).toBe(a);
  expect(await authorize("https://b.example", true)).not.toBe(a);
});
