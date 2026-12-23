import { createAgent, generateAgentKey } from "@hey-stranger/auth/agent";
import {
  createAgentVerifier,
  createStrangerVerifier,
} from "@hey-stranger/auth/server";
import { expect, test } from "@playwright/test";
import { decodeJwt, importJWK, SignJWT } from "jose";

const appOrigin = "https://notes.example";
const other = "https://other.example";
test("agent identity stays private per origin and requires an opted-in verifier", async ({
  baseURL,
}) => {
  const issuer = baseURL ?? "";
  const key = await generateAgentKey();
  const agent = createAgent(issuer, key);
  await expect(agent.signIn(appOrigin)).rejects.toThrow();
  const { fingerprint } = await agent.register("Notebook");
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
  const key = await generateAgentKey();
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
      await sign(issuer).sign(
        await importJWK(await generateAgentKey(), "ES256")
      )
    )
  ).toBe(400);
  const signed = await sign(issuer).sign(privateKey);
  expect((await Promise.all([send(signed), send(signed)])).sort()).toEqual([
    200, 400,
  ]);
});
