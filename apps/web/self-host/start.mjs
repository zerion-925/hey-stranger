import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import app from "../dist/node/worker.js";
import { setClientIP } from "./client-ip.mjs";
import { openDatabase } from "./database.mjs";

const issuer = process.env.ISSUER ?? "http://localhost:4173";
const url = new URL(issuer);
if (
  url.origin !== issuer ||
  (issuer !== "http://localhost:4173" &&
    (url.protocol !== "https:" || !process.env.SIGNING_KEYS))
) {
  throw new Error("Configure a canonical HTTPS ISSUER and SIGNING_KEYS");
}
const assets = new Hono();
assets.use("*", async (c, next) => {
  c.header("Referrer-Policy", "no-referrer");
  c.header("Content-Security-Policy", "frame-ancestors 'none'");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Cache-Control", "no-cache");
  await next();
});
assets.get("*", serveStatic({ root: "./dist/client" }));
assets.get("*", serveStatic({ path: "./dist/client/index.html" }));
const env = {
  ASSETS: assets,
  DB: openDatabase(process.env.DATABASE_PATH ?? "hey-stranger.sqlite"),
  ISSUER: issuer,
  SIGNING_KEYS: process.env.SIGNING_KEYS,
};
serve({
  fetch(req, info) {
    const incoming = new URL(req.url);
    if (incoming.host !== url.host) {
      return new Response(null, { status: 400 });
    }
    incoming.protocol = url.protocol;
    const request = new Request(incoming, req);
    setClientIP(
      request,
      info.incoming.socket.remoteAddress,
      process.env.TRUST_PROXY === "1"
    );
    return app.fetch(request, env);
  },
  hostname: "127.0.0.1",
  port: Number(process.env.PORT ?? 4173),
});
