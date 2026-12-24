import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";

interface Bindings {
  ASSETS: Fetcher;
  DB: D1Database;
  ISSUER: string;
  SIGNING_KEYS?: string;
}
export interface App {
  Bindings: Bindings;
}
export type Ctx = Context<App>;
export const now = () => Math.floor(Date.now() / 1000);
export function secret() {
  return (
    crypto.randomUUID().replaceAll("-", "") +
    crypto.randomUUID().replaceAll("-", "")
  );
}
export async function hash(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}
export function reject(): never {
  throw new HTTPException(400, { message: "Request rejected" });
}
function cookieName(c: Ctx, key: string) {
  return c.env.ISSUER.startsWith("https:") ? `__Host-hs-${key}` : `hs-${key}`;
}
export function cookie(c: Ctx, key: string) {
  return getCookie(c, cookieName(c, key)) ?? "";
}
export function writeCookie(
  c: Ctx,
  key: string,
  value: string,
  maxAge: number
) {
  setCookie(c, cookieName(c, key), value, {
    httpOnly: true,
    maxAge,
    path: "/",
    sameSite: "Lax",
    secure: c.env.ISSUER.startsWith("https:"),
  });
}
export function sql(
  c: Ctx,
  query: string,
  ...values: (string | number | null)[]
) {
  const stmt = c.env.DB.prepare(query);
  return values.length ? stmt.bind(...values) : stmt;
}
export async function session(c: Ctx) {
  return sql(
    c,
    "SELECT s.id,s.account,coalesce(p.verified,s.created) AS verified FROM sessions s LEFT JOIN session_proofs p ON p.session=s.id WHERE s.id=? AND s.expires>?",
    await hash(cookie(c, "session")),
    now()
  ).first<{ id: string; account: string; verified: number }>();
}

export async function requireSession(c: Ctx, fresh = false) {
  const current = await session(c);
  const expected = c.req.header("X-HS-Session");
  if (!current || (expected !== undefined && expected !== current.id)) {
    return reject();
  }
  if (fresh && current.verified < now() - 300) {
    throw new HTTPException(428, {
      res: c.text("Confirm with a passkey", 428, {
        "Cache-Control": "no-store",
        "X-HS-Session": current.id,
      }),
    });
  }
  return current;
}
export async function limit(c: Ctx, key: string, max: number) {
  const time = now();
  const bucket = await hash(key + Math.floor(time / 900));
  await sql(c, "DELETE FROM limits WHERE expires<=?", time).run();
  const value = await sql(
    c,
    "INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits",
    bucket,
    time + 900
  ).first<number>("hits");
  if (!value || value > max) {
    throw new HTTPException(429, {
      res: c.text("Try again later", 429, {
        "Retry-After": String(900 - (time % 900)),
      }),
    });
  }
}
