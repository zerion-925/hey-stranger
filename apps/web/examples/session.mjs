import { createHash, randomBytes } from "node:crypto";
import { VerificationError } from "@hey-stranger/auth/server";

const digest = (id) => createHash("sha256").update(id).digest("hex");

export function sessionApp({ appOrigin, verify, login, callback }) {
  const sessions = new Map();
  const secure = appOrigin.startsWith("https:");
  const name = secure ? "__Host-app" : "app";
  const cookie = (value, age) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? "; Secure" : ""}`;

  async function signIn(req, res, previous) {
    const bearer = req.headers.authorization;
    if (!bearer?.startsWith("Bearer ")) {
      return res.writeHead(401).end();
    }
    try {
      const { issuer, userId } = await verify(bearer.slice(7));
      const id = randomBytes(32).toString("base64url");
      sessions.delete(previous);
      sessions.set(digest(id), {
        expires: Date.now() + 3_600_000,
        issuer,
        userId,
      });
      return res.writeHead(204, { "Set-Cookie": cookie(id, 3600) }).end();
    } catch (error) {
      const rejected =
        error instanceof VerificationError && error.reason !== "unavailable";
      return res.writeHead(rejected ? 401 : 503).end();
    }
  }
  function sessionKey(req) {
    const saved = req.headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`));
    const key = digest(saved?.slice(name.length + 1) ?? "");
    for (const [id, session] of sessions) {
      if (session.expires <= Date.now()) {
        sessions.delete(id);
      }
    }
    return key;
  }
  function profile(res, key) {
    const session = sessions.get(key);
    if (!session) {
      return res.writeHead(401).end();
    }
    return res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify(session));
  }
  return function handle(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    const [path] = req.url.split("?");
    const key = sessionKey(req);
    if (req.method === "POST" && req.headers.origin !== appOrigin) {
      return res.writeHead(403).end();
    }
    if (req.method === "POST" && path === "/api/session") {
      return signIn(req, res, key);
    }
    if (req.method === "POST" && path === "/api/logout") {
      sessions.delete(key);
      return res.writeHead(204, { "Set-Cookie": cookie("", 0) }).end();
    }
    if (req.method !== "GET") {
      return res.writeHead(404).end();
    }
    if (path === "/api/me") {
      return profile(res, key);
    }
    if (path === "/" || path === "/auth/callback") {
      return res
        .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        .end(path === "/" ? login : callback);
    }
    return res.writeHead(404).end();
  };
}
