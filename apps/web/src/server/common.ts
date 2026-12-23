import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";

interface Bindings {
  ASSETS: Fetcher;
  DB: D1Database;
  ISSUER: string;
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
    "SELECT * FROM sessions WHERE id=? AND expires>?",
    await hash(cookie(c, "session")),
    now()
  ).first<{ id: string; account: string; created: number }>();
}
