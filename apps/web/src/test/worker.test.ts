import { expect, it } from "vitest";
import app from "../worker";

it("reports worker health without any service bindings", async () => {
  const response = await app.request("/api/health");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

it("keeps unknown API paths out of the SPA fallback", async () => {
  const response = await app.request("/api/items");
  expect(response.status).toBe(404);
});
