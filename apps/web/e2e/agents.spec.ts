import {
  createPkceBundle,
  createSignInUrl,
  exchangeCode,
  parseCallback,
} from "@hey-stranger/auth";
import {
  createAgentVerifier,
  createDelegationVerifier,
  createStrangerVerifier,
} from "@hey-stranger/auth/server";
import { expect, test } from "@playwright/test";
import { decodeJwt, importJWK, SignJWT } from "jose";
import {
  createAgent,
  generateAgentKey,
} from "../../../skills/hey-stranger/scripts/agent.mjs";

const appOrigin = "https://notes.example";
const other = "https://other.example";
test("agent identity stays private per origin and requires an opted-in verifier", async ({
  baseURL,
}) => {
  const issuer = baseURL ?? "";
  const key = generateAgentKey();
  const agent = createAgent(issuer, key);
  await expect(agent.signIn(appOrigin)).rejects.toThrow();
  const { fingerprint } = await agent.register("Notebook");
  expect(await agent.register("Notebook")).toEqual({ fingerprint });
  await expect(agent.register("Duplicate")).rejects.toThrow();
  const token = await agent.signIn(appOrigin);
  const verify = createAgentVerifier({ appOrigin, issuer });
  const { agentId, claims } = await verify(token);
  expect(agentId.startsWith("agent:")).toBe(true);
  expect(JSON.stringify(claims)).not.toContain(fingerprint);
  expect(claims.act).toBeUndefined();
  expect(
    (await verify(await createAgent(issuer, key).signIn(appOrigin))).agentId
  ).toBe(agentId);
  await expect(
    createStrangerVerifier({ appOrigin, issuer })(token)
  ).rejects.toThrow();
  const second = await agent.signIn(other);
  expect(decodeJwt(second).sub).not.toBe(agentId);
  await expect(verify(second)).rejects.toThrow();
});

test("one signed challenge cannot be replayed or used at another issuer", async ({
  baseURL,
  request,
}) => {
  const issuer = baseURL ?? "";
  const key = generateAgentKey();
  await createAgent(issuer, key).register("Signed requests");
  const { kty, x, y, crv } = key;
  const { nonce } = await (
    await request.post("/agent/challenge", { data: {} })
  ).json();
  const sign = (target: string) =>
    new SignJWT({ action: "sign-in", origin: appOrigin })
      .setProtectedHeader({
        alg: "ES256",
        jwk: { crv, kty, x, y },
        typ: "hey-stranger-proof+jwt",
      })
      .setAudience(`${target}/agent/prove`)
      .setJti(nonce)
      .setIssuedAt()
      .setExpirationTime("60s");
  const privateKey = await importJWK(key, "ES256");
  const send = async (proof: string) =>
    (await request.post("/agent/prove", { data: { proof } })).status();
  expect(await send(await sign(other).sign(privateKey))).toBe(400);
  expect(
    await send(
      await sign(issuer).sign(await importJWK(generateAgentKey(), "ES256"))
    )
  ).toBe(400);
  const signed = await sign(issuer).sign(privateKey);
  expect((await Promise.all([send(signed), send(signed)])).sort()).toEqual([
    200, 400,
  ]);
});

test("claiming needs a passkey, preserves IDs and never allows a transfer", async ({
  baseURL,
  page,
}) => {
  const issuer = baseURL ?? "";
  const agent = createAgent(issuer, generateAgentKey());
  const verify = createAgentVerifier({ appOrigin, issuer });
  await agent.register("Private agent");
  const token = await agent.signIn(appOrigin);
  const { agentId } = await verify(token);
  const old = await agent.claimLink();
  const link = await agent.claimLink();
  await page.goto(old.url);
  await expect(page.getByRole("alert")).toContainText("expired");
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
  await page.goto(link.url);
  await expect(page.getByText(link.fingerprint)).toBeVisible();
  await expect(page).toHaveURL(`${issuer}/claim`);
  await page.getByText("Claim with a passkey").click();
  await expect(
    page.getByRole("heading", { name: "Claimed agents" })
  ).toBeVisible();
  await expect(agent.claimLink()).rejects.toThrow();
  expect((await verify(await agent.signIn(appOrigin))).agentId).toBe(agentId);
  await page.goto(link.url);
  await expect(page.getByRole("alert")).toContainText("expired");
  await page.goto("/me");
  await page.getByText("Manage key").click();
  await page.getByText("Revoke agent key").click();
  await expect(page.getByText("Key revoked")).toBeVisible();
  await expect(agent.signIn(appOrigin)).rejects.toThrow();
  await expect(verify(token)).rejects.toThrow();
  await expect(agent.register("Private agent")).rejects.toThrow();
  const replacement = createAgent(issuer, generateAgentKey());
  const { code, fingerprint } = await replacement.prepareKey();
  await page.getByLabel("Replacement code").fill(code);
  await page.getByText("Replace key").click();
  await expect(page.getByText(fingerprint)).toBeVisible();
  await expect(agent.signIn(appOrigin)).rejects.toThrow();
  const next = await replacement.signIn(appOrigin);
  expect((await verify(next)).agentId).toBe(agentId);
  await page.getByText("Delete account").click();
  await page.getByLabel("Type DELETE").fill("DELETE");
  await page.getByText("Delete permanently").click();
  await page.waitForURL(`${issuer}/`);
  await expect(verify(next)).rejects.toThrow();
  await expect(replacement.signIn(appOrigin)).rejects.toThrow();
});

test("delegation requires separate approval for a connected app and ends on revocation", async ({
  baseURL,
  page,
}) => {
  const issuer = baseURL ?? "";
  const config = { appOrigin, issuer };
  const agent = createAgent(issuer, generateAgentKey());
  await agent.register("Research");
  const independent = await agent.signIn(appOrigin);
  const verifyAgent = createAgentVerifier(config);
  const { agentId } = await verifyAgent(independent);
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
  await page.goto((await agent.claimLink()).url);
  await page.getByText("Claim with a passkey").click();
  await expect(
    page.getByText("Connect an app first", { exact: false })
  ).toBeVisible();
  await expect(agent.actForOwner(appOrigin)).rejects.toThrow();
  const bundle = await createPkceBundle();
  await page.route(`${appOrigin}/auth/callback**`, (route) =>
    route.fulfill({ body: "ok" })
  );
  await page.goto(createSignInUrl({ ...config, ...bundle }));
  await page.getByRole("button", { exact: true, name: "Allow" }).click();
  await page.waitForURL(`${appOrigin}/auth/callback**`);
  const code = parseCallback(new URL(page.url()), bundle.state);
  const human = await exchangeCode({
    ...config,
    code,
    verifier: bundle.verifier,
  });
  const verifyHuman = createStrangerVerifier(config);
  const { userId } = await verifyHuman(human);
  const verify = createDelegationVerifier(config);
  await expect(verify(independent)).rejects.toThrow();
  await expect(verify(human)).rejects.toThrow();
  await page.goto("/me");
  await expect(agent.actForOwner(appOrigin)).rejects.toThrow();
  await page.getByLabel("Connected app").selectOption(appOrigin);
  await page.getByText("Approve delegation").click();
  await expect(page.getByText("Revoke delegation")).toBeVisible();
  await expect(agent.actForOwner(other)).rejects.toThrow();
  const delegated = await agent.actForOwner(appOrigin);
  expect(await verify(delegated)).toMatchObject({ agentId, userId });
  await expect(verifyHuman(delegated)).rejects.toThrow();
  await expect(verifyAgent(delegated)).rejects.toThrow();
  await page.getByText("Revoke delegation").click();
  await expect(page.getByText("Revoke delegation")).toHaveCount(0);
  await expect(verify(delegated)).rejects.toThrow();
  await expect(agent.actForOwner(appOrigin)).rejects.toThrow();
  expect((await verifyAgent(independent)).agentId).toBe(agentId);
  await page.getByText("Approve delegation").click();
  await expect(page.getByText("Revoke delegation")).toBeVisible();
  const reissued = await agent.actForOwner(appOrigin);
  await expect(verify(delegated)).rejects.toThrow();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("Revoke delegation")).toHaveCount(0);
  await expect(verify(reissued)).rejects.toThrow();
  await expect(agent.actForOwner(appOrigin)).rejects.toThrow();
});
