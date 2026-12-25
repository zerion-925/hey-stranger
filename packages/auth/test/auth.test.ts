import { once } from "node:events";
import { createServer } from "node:http";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { expect, it } from "vitest";
import {
  createPkceBundle,
  createSignInUrl,
  parseCallback,
  safeReturnTo,
} from "../src/index";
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
  expect(url.searchParams.get("client_id")).toBe("origin:https://app.example");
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
  let failure = 401;
  const server = createServer((req, res) => {
    if (failure === 503) {
      res.writeHead(503).end();
      return;
    }
    if (req.url === "/session/check") {
      res
        .writeHead(failure)
        .end(
          failure === 401
            ? JSON.stringify({ reason: "revoked", status: "login_required" })
            : "broken"
        );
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
    await expect(verify(await issue("-1s"))).rejects.toMatchObject({
      reason: "expired",
    });
    await expect(verify("bad")).rejects.toMatchObject({
      reason: "invalid_token",
    });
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
    ).rejects.toMatchObject({ reason: "revoked" });
    const online = createStrangerVerifier({
      appOrigin,
      authorizationCheck: "required",
      issuer,
    });
    for (const status of [200, 429, 503]) {
      failure = status;
      // biome-ignore lint/performance/noAwaitInLoops: The test server returns one failure mode at a time.
      await expect(online(token)).rejects.toMatchObject({
        reason: "unavailable",
      });
    }
    await expect(
      createStrangerVerifier({ appOrigin, issuer })(token)
    ).rejects.toMatchObject({ reason: "unavailable" });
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
        callbackPath: "/auth/callback",
        expires: Date.now() + 10_000,
        state: "s",
        verifier: "test",
      })
    );
    const { createStranger } = await import("../src/index");
    const auth = createStranger("https://id.example");
    const pending = auth.handleCallback();
    auth.signOut();
    deferred.resolve(Response.json({ id_token: "late", token_type: "Bearer" }));
    await pending;
    expect(storage.size).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("restricts authorization and parsing to the configured callback", async () => {
  const config = {
    appOrigin: "https://app.example",
    callbackPath: "/hey-stranger/callback",
    issuer: "https://id.example",
    ...(await createPkceBundle()),
  };
  const url = new URL(createSignInUrl(config));
  const redirect = url.searchParams.get("redirect_uri");
  expect(redirect).toBe("https://app.example/hey-stranger/callback");
  const callback = new URL(`${redirect}?code=ok&state=${config.state}`);
  expect(parseCallback(callback, config.state, config.callbackPath)).toBe("ok");
  expect(() => parseCallback(callback, config.state)).toThrow();
  for (const callbackPath of [
    "/",
    "//elsewhere",
    "/auth/callback?next=/",
    "/custom",
  ]) {
    expect(() => createSignInUrl({ ...config, callbackPath })).toThrow();
  }
});

it("preserves local routes and rejects navigation off-site or back to a callback", () => {
  const route = "/tasks?tag=work%20items#due";
  expect(safeReturnTo(route)).toBe(route);
  for (const value of [
    undefined,
    2,
    "",
    "https://other.example",
    "javascript:alert(1)",
    "//other.example",
    "/\\other.example",
    "/a/..//other.example",
    "/%2Fother.example",
    "/%5cother.example",
    "/auth/callback?code=x",
    "/hey-stranger/callback#again",
    "/foo/../auth/callback/",
    "/%61uth/callback",
    "/bad%xx",
  ]) {
    expect(safeReturnTo(value)).toBe("/");
  }
});
