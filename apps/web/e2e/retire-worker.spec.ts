import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { expect, test } from "@playwright/test";

test("a returning browser replaces the stale navigation fallback with discovery JSON", async ({
  page,
}) => {
  const path = "/.well-known/openid-configuration";
  let script = `self.addEventListener("fetch", event => {
    if (event.request.mode === "navigate") {
      event.respondWith(new Response("Not Found", {headers: {"Content-Type": "text/html"}}));
    }
  });`;
  const server = createServer((req, res) => {
    if (req.url === "/sw.js") {
      res
        .writeHead(200, {
          "Cache-Control": "no-store",
          "Content-Type": "text/javascript",
        })
        .end(script);
    } else if (req.url === path) {
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end('{"issuer":"example"}');
    } else {
      res.writeHead(200, { "Content-Type": "text/html" }).end("Home");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Missing address");
    }
    const origin = `http://127.0.0.1:${address.port}`;
    await page.goto(origin);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    await page.goto(origin + path);
    await expect(page.locator("body")).toHaveText("Not Found");
    script = readFileSync("src/server/retire-worker.js", "utf8");
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });
    await expect(page.locator("body")).toContainText('"issuer"');
    expect(
      await page.evaluate(
        async () => (await navigator.serviceWorker.getRegistrations()).length
      )
    ).toBe(0);
    expect(await (await page.reload())?.json()).toEqual({ issuer: "example" });
  } finally {
    server.close();
  }
});
