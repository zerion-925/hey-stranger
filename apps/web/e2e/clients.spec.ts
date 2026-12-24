import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { expect, test } from "@playwright/test";
import { build } from "vite";
import metadata from "../../../packages/auth/package.json" with {
  type: "json",
};
import { signup } from "./signup";

const hosted = `<body><p></p><button></button>
<script src="http://localhost:4173/hey-stranger.js" data-callback-path="/hey-stranger/callback"></script>
<script>
const auth=window.HeyStranger
function update(message){
const {status,identity}=auth.getIdentity()
document.querySelector('p').textContent=message||status
const button=document.querySelector('button')
button.textContent=identity?'Logout':'Login'
button.onclick=identity?auth.signOut:()=>auth.signIn()
}
auth.subscribe(update)
auth.ready.then(()=>update()).catch(e=>update(e.message))
</script>`;
async function react() {
  const result = await build({
    build: {
      lib: { entry: "e2e/consumer.tsx", formats: ["iife"], name: "Example" },
      write: false,
    },
    configFile: false,
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "error",
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!(bundle && "output" in bundle)) {
    throw new Error("No React output");
  }
  return `<body><script>${bundle.output[0].code}</script>`;
}
for (const example of ["hosted", "react"]) {
  test(`${example} handles denial, sign-in and local sign-out`, async ({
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
    const body = example === "hosted" ? hosted : await react();
    const server = createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(body);
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") {
        throw new Error("Missing test server address");
      }
      const origin = `http://127.0.0.1:${address.port}`;
      const route = "/tasks?filter=today#due";
      const callback = `${origin}/hey-stranger/callback`;
      await page.goto(origin + route);
      await page.getByText("Login", { exact: true }).click({ timeout: 5000 });
      await page.waitForURL("**/authorize?**");
      const params = new URL(page.url()).searchParams;
      expect(params.get("redirect_uri")).toBe(callback);
      expect(params.has("returnTo")).toBe(false);
      expect(page.url()).not.toContain("tasks");
      await signup(page);
      await page.getByText("I saved my codes").click();
      await page.getByText("Deny").click();
      await expect(page.getByText("Sign-in denied")).toBeVisible();
      await expect(page).toHaveURL(callback);
      await page.goto(origin + route);
      await page.getByText("Login", { exact: true }).click();
      await page.getByText("Allow", { exact: true }).click();
      const expected =
        example === "hosted" ? route : "/dashboard?view=mine#top";
      await expect(page).toHaveURL(origin + expected);
      await expect(page.getByText("active", { exact: true })).toBeVisible();
      await page.getByText("Logout").click();
      await expect(page.getByText("signed-out")).toBeVisible();
    } finally {
      server.close();
    }
  });
}

test("immutable caching is reserved for published script versions", async ({
  request,
}) => {
  const alias = await request.get("/hey-stranger.js");
  const versioned = await request.get(`/hey-stranger-${metadata.version}.js`);
  expect(versioned.status()).toBe(200);
  expect(versioned.headers()["cache-control"]).toContain("immutable");
  expect(await versioned.text()).toBe(await alias.text());
  const previous = await request.get("/hey-stranger-0.1.0.js");
  expect(
    createHash("sha256")
      .update(await previous.body())
      .digest("hex")
  ).toBe("fdc88d6b31940ef06a4f986377ba8682c807696f817b546f7eb84ef1466a94ef");
  const missing = await request.get("/hey-stranger-0.0.0.js");
  expect(missing.status()).toBe(404);
  expect(missing.headers()["cache-control"]).toBe("no-store");
});
