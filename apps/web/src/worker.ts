import { Hono } from "hono";
import { account } from "./server/account";
import { authorization } from "./server/authorization";
import { type App, reject } from "./server/common";
import { passkeys } from "./server/passkeys";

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
app.route("/api", passkeys);
app.route("/api", account);
app.route("/", authorization);
app.all("/api/*", (c) => c.notFound());
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));
export default app;
