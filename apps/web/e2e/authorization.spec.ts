import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createLocalJWKSet, jwtVerify } from "jose";
import { signup } from "./signup";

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
  await page.goto("/auth");
  const username = await signup(page);
  const recovery =
    (await page.getByLabel("Recovery codes").inputValue()).split("\n")[0] ?? "";
  await page.getByText("I saved my codes").click();
  await expect(page.getByText(username, { exact: true })).toBeVisible();
  const issuer = new URL(page.url()).origin;
  await page.route("https://*.example/*/callback**", (route) =>
    route.fulfill({ body: "ok" })
  );
  async function authorize(
    origin: string,
    allow: boolean,
    withName = false,
    path = "/auth/callback"
  ) {
    const verifier = randomBytes(32).toString("base64url");
    const redirect = origin + path;
    const state = randomBytes(16).toString("hex");
    const params = new URLSearchParams({
      client_id: `origin:${origin}`,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      redirect_uri: redirect,
      scope: withName ? "name" : "",
      state,
    });
    await page.goto(`${issuer}/authorize?${params}`);
    if (withName) {
      await page.getByText("Share name", { exact: false }).click();
    }
    if (allow) {
      await page.getByText("Allow", { exact: true }).click();
    }
    await page.waitForURL(`${redirect}**`, { timeout: 5000 });
    const query = new URL(page.url()).searchParams;
    expect(query.get("state")).toBe(state);
    const exchange = (
      v: string,
      uri = redirect,
      clientId = `origin:${origin}`
    ) =>
      page.request.post(`${issuer}/token`, {
        form: {
          client_id: clientId,
          code: query.get("code") ?? "",
          code_verifier: v,
          grant_type: "authorization_code",
          redirect_uri: uri,
        },
      });
    expect(
      (
        await exchange(verifier, redirect, "origin:https://wrong.example")
      ).status()
    ).toBe(400);
    expect((await exchange("x".repeat(43))).ok()).toBe(false);
    const other =
      path === "/auth/callback" ? "/hey-stranger/callback" : "/auth/callback";
    expect((await exchange(verifier, origin + other)).ok()).toBe(false);
    const token = await (await exchange(verifier)).json();
    expect(token.token_type).toBe("Bearer");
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
    expect(JSON.stringify(payload)).not.toContain(username);
    expect(payload).not.toHaveProperty("pii_sub");
    expect(payload.name).toBe(withName ? "River" : undefined);
    return payload.sub;
  }
  const a = await authorize("https://a.example", true);
  expect(
    await authorize("https://a.example", false, false, "/hey-stranger/callback")
  ).toBe(a);
  expect(await authorize("https://b.example", true)).not.toBe(a);

  await page.goto(`${issuer}/me`);
  await page.getByLabel("Display name").fill("River");
  await page.getByText("Save name").click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
  expect(await authorize("https://a.example", true, true)).toBe(a);
  await page.goto(`${issuer}/me`);
  await page.getByText("Disconnect").first().click();
  await expect(page.getByText("Disconnect")).toHaveCount(1);
  await page.getByText("Sign out everywhere").click();
  await page.waitForURL(`${issuer}/auth`);
  await page.goto(`${issuer}/recover`);
  await page.getByLabel("Recovery code").fill(recovery);
  await page.getByText("Register replacement passkey").click();
  await page.getByText("I saved my codes").click();
  await expect(page.getByText(username, { exact: true })).toBeVisible();
  expect(await authorize("https://a.example", true)).toBe(a);
  await page.goto(`${issuer}/me`);
  await page.getByText("Delete account").click();
  await page.getByLabel("Type DELETE").fill("DELETE");
  await page.getByText("Delete permanently").click();
  await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
});

test("Cancel supersedes a delayed automatic authorization", async ({
  page,
}) => {
  const target = "https://app.example/auth/callback";
  const state = "s".repeat(32);
  const params = new URLSearchParams({
    code_challenge: "a".repeat(43),
    code_challenge_method: "S256",
    redirect_uri: target,
    state,
  });
  const callbacks: string[] = [];
  await page.route(`${target}**`, (route) => {
    callbacks.push(route.request().url());
    return route.fulfill({ body: "Done" });
  });
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { active: true } })
  );
  const submitted = Promise.withResolvers<void>();
  const cancelled = Promise.withResolvers<void>();
  const released = Promise.withResolvers<void>();
  await page.route("**/api/authorize", async (route) => {
    if (route.request().postDataJSON().decision === "deny") {
      cancelled.resolve();
      await released.promise;
      await route.continue();
    } else {
      submitted.resolve();
      await cancelled.promise;
      await route.fulfill({
        json: { redirect: `${target}?state=${state}&code=late` },
      });
      released.resolve();
    }
  });
  await page.goto(`/authorize?${params}`);
  await submitted.promise;
  await page.getByRole("button", { exact: true, name: "Cancel" }).click();
  await page.waitForURL(`${target}**`);
  expect(callbacks).toEqual([`${target}?state=${state}&error=access_denied`]);
});
