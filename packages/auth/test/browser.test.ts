import { afterEach, expect, it, vi } from "vitest";
import { createStranger, exchangeCode } from "../src/index";

const issuer = "https://id.example";
const key = `hey-stranger:${issuer}`;
const pending = `${key}:pending`;
function setup() {
  const url = new URL("https://app.example/auth/callback?state=old&code=code");
  const storage = new Map<string, string>();
  const claims = {
    aud: `origin:${url.origin}`,
    exp: Math.floor(Date.now() / 1000) + 5,
    iss: issuer,
    sub: "human:abc",
  };
  const token = `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
  storage.set(
    pending,
    JSON.stringify({
      callbackPath: url.pathname,
      expires: Date.now() + 10_000,
      returnTo: "/tasks",
      state: "new",
      verifier: "v",
    })
  );
  vi.stubGlobal("location", url);
  vi.stubGlobal("history", {
    replaceState: () => {
      url.search = "";
    },
  });
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => storage.get(k),
    removeItem: (k: string) => storage.delete(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  });
  return { client: createStranger(issuer), storage, token, url };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("leaves newer transactions intact and shares one exchange after URL cleanup", async () => {
  const { url, storage, token, client } = setup();
  await expect(client.handleCallback()).rejects.toThrow("state");
  expect(storage.has(pending)).toBeTruthy();
  url.search = "?state=new&code=fresh";
  const submit = vi.fn((_url: string, init: RequestInit) => {
    expect((init.body as URLSearchParams).get("client_id")).toBe(
      "origin:https://app.example"
    );
    return Response.json({ id_token: token, token_type: "Bearer" });
  });
  vi.stubGlobal("fetch", submit);
  const a = client.handleCallback({ autoRedirect: false });
  const b = createStranger(issuer).handleCallback();
  expect(await Promise.all([a, b])).toEqual(["/tasks", "/tasks"]);
  expect(submit).toHaveBeenCalledOnce();
  expect(storage.get(key)).toBe(token);
  expect(storage.has(pending)).toBeFalsy();
});
it("consumes a matching denial just once", async () => {
  const { url, storage, client } = setup();
  url.search = "?state=new&error=access_denied";
  await expect(client.handleCallback()).rejects.toThrow("denied");
  expect(storage.has(pending)).toBeFalsy();
  await expect(client.handleCallback()).rejects.toThrow("Missing");
});
it("handles blocked storage without starting a redirect", async () => {
  const { client } = setup();
  vi.stubGlobal("sessionStorage", undefined);
  expect(client.getIdentity().status).toBe("signed-out");
  await expect(client.signIn()).rejects.toThrow("storage");
  client.signOut();
});
it("notifies same-tab clients only once at expiry", () => {
  vi.useFakeTimers();
  const { token, storage, client } = setup();
  storage.set(key, token);
  const listener = vi.fn();
  const stop = client.subscribe(listener);
  vi.advanceTimersByTime(20_000);
  expect(listener).toHaveBeenCalledOnce();
  expect(client.getIdentity().status).toBe("expired");
  createStranger(issuer).signOut();
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
});
it("shares checks, preserves identity during outages and keeps pending login after revocation", async () => {
  const { token, storage, client } = setup();
  storage.set(key, token);
  const submit = vi
    .fn()
    .mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce(
      Response.json(
        { reason: "revoked", status: "login_required" },
        { status: 401 }
      )
    );
  vi.stubGlobal("fetch", submit);
  expect(
    await Promise.all([
      client.checkSessionStatus(),
      createStranger(issuer).checkSession(),
    ])
  ).toEqual(["unavailable", false]);
  expect(submit).toHaveBeenCalledOnce();
  expect(storage.get(key)).toBe(token);
  expect(await client.checkSession()).toBe(false);
  expect(client.getLastCheck()).toBe("revoked");
  expect(storage.has(key)).toBeFalsy();
  expect(storage.has(pending)).toBeTruthy();
});

it("requires an explicit rejection before clearing local state on a 401", async () => {
  const { token, storage, client } = setup();
  storage.set(key, token);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ error: "proxy" }, { status: 401 }))
      .mockResolvedValueOnce(
        Response.json({ status: "login_required" }, { status: 401 })
      )
  );
  expect(await client.checkSessionStatus()).toBe("unavailable");
  expect(storage.get(key)).toBe(token);
  expect(await client.checkSessionStatus()).toBe("invalid_token");
  expect(storage.has(key)).toBe(false);
});

it("rejects a non-Bearer token response", async () => {
  vi.stubGlobal("fetch", () =>
    Response.json({ id_token: "abc", token_type: "other" })
  );
  await expect(
    exchangeCode({
      appOrigin: "https://app.example",
      code: "code",
      issuer,
      verifier: "test",
    })
  ).rejects.toThrow("Invalid identity token response");
});
