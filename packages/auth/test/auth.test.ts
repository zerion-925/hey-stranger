import { once } from "node:events";
import { createServer } from "node:http";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { expect, it } from "vitest";
import { createPkceBundle, createSignInUrl, parseCallback } from "../src/index";
import { createStrangerVerifier } from "../src/server";

it("validates state on success and denial", async () => {
  const bundle = await createPkceBundle();
  const url = new URL(
    createSignInUrl({
      appOrigin: "https://app.example",
      displayName: true,
      issuer: "https://id.example",
      ...bundle,
    })
  );
  expect(url.searchParams.get("code_challenge")).toHaveLength(43);
  expect(url.searchParams.get("scope")).toBe("name");
  expect(url.href).not.toContain(bundle.verifier);
  const target = new URL(
    "https://app.example/auth/callback?code=abc&state=other"
  );
  expect(() => parseCallback(target, bundle.state)).toThrow("state");
  target.search = "?error=access_denied&state=other";
  expect(() => parseCallback(target, bundle.state)).toThrow("state");
});
it("verifies signed identity and rejects wrong audiences, expiry and online revocation", async () => {
  const pair = await generateKeyPair("ES256");
  const key = await exportJWK(pair.publicKey);
  const server = createServer((req, res) => {
    if (req.url === "/session/check") {
      res.writeHead(401).end();
      return;
    }
    res.end(JSON.stringify({ keys: [key] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Missing address");
    }
    const issuer = `http://127.0.0.1:${addr.port}`;
    const appOrigin = "https://app.example";
    const issue = (exp: string, claims = {}, subject = "human:abc") =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: "ES256" })
        .setSubject(subject)
        .setIssuer(issuer)
        .setAudience(`origin:${appOrigin}`)
        .setJti("123")
        .setIssuedAt()
        .setExpirationTime(exp)
        .sign(pair.privateKey);
    const verify = createStrangerVerifier({ appOrigin, issuer });
    const token = await issue("5m");
    expect((await verify(token)).userId).toBe("human:abc");
    await expect(
      verify(await issue("5m", { act: { sub: "agent:xyz" } }))
    ).rejects.toThrow();
    await expect(verify(await issue("5m", {}, "agent:xyz"))).rejects.toThrow();
    await expect(verify(await issue("-1s"))).rejects.toThrow();
    await expect(
      createStrangerVerifier({ appOrigin: "https://evil.example", issuer })(
        token
      )
    ).rejects.toThrow();
    await expect(
      createStrangerVerifier({
        appOrigin,
        authorizationCheck: "required",
        issuer,
      })(token)
    ).rejects.toThrow();
  } finally {
    server.close();
  }
});

it("ignores an exchange completing after sign-out", async () => {
  const storage = new Map();
  const url = new URL("https://app.example/auth/callback?code=a&state=s");
  const { vi } = await import("vitest");
  const deferred = Promise.withResolvers<Response>();
  vi.stubGlobal("location", url);
  vi.stubGlobal("history", { replaceState: vi.fn() });
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => storage.get(k),
    removeItem: (k: string) => storage.delete(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  });
  vi.stubGlobal("fetch", () => deferred.promise);
  try {
    storage.set(
      "hey-stranger:https://id.example:pending",
      JSON.stringify({
        expires: Date.now() + 10_000,
        state: "s",
        verifier: "test",
      })
    );
    const { createStranger } = await import("../src/index");
    const auth = createStranger("https://id.example");
    const pending = auth.handleCallback();
    auth.signOut();
    deferred.resolve(Response.json({ id_token: "late" }));
    await pending;
    expect(storage.size).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
