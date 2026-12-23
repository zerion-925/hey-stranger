import { Hono } from "hono";
import { account } from "./server/account";
import { agents } from "./server/agents";
import { authorization } from "./server/authorization";
import { type App, reject } from "./server/common";
import { guides } from "./server/guides";
import { passkeys } from "./server/passkeys";

import { publicSite } from "./server/public-pages";

const app = new Hono<App>();
app.get("/api/health", (c) => c.json({ status: "ok" }));
app.use("/api/*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  const url = new URL(c.req.url);
  if (
    url.origin !== c.env.ISSUER ||
    (url.protocol !== "https:" && url.hostname !== "localhost")
  ) {
    return reject();
  }
  if (
    c.req.method !== "GET" &&
    (c.req.header("origin") !== url.origin ||
      !c.req.header("content-type")?.startsWith("application/json"))
  ) {
    return reject();
  }
  await next();
});
app.route("/agent", agents);
app.all("/agent/*", (c) => c.notFound());
app.route("/api", passkeys);
app.route("/api", account);
app.route("/", authorization);
app.route("/", publicSite);
app.route("/", guides);
app.all("/api/*", (c) => c.notFound());
app.all("*", async (c) => {
  const response = await c.env.ASSETS.fetch(c.req.raw);
  if (!c.req.path.startsWith("/hey-stranger-")) {
    return response;
  }
  // Both asset servers can return the SPA shell for an unknown version.
  const type = response.headers.get("content-type") ?? "";
  if (
    response.status !== 304 &&
    !(response.ok && type.includes("javascript"))
  ) {
    return c.text("Script not found", 404, { "Cache-Control": "no-store" });
  }
  const asset = new Response(response.body, response);
  asset.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return asset;
});
export default app;
