import { resolve } from "node:path";

import { defineConfig, devices } from "@playwright/test";

const testState = resolve(".wrangler", `test-${process.pid}`);
export default defineConfig({
  fullyParallel: true,
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  retries: process.env.CI ? 2 : 0,
  testDir: "./e2e",
  use: { baseURL: "http://localhost:4173", trace: "on-first-retry" },
  webServer: {
    command: process.env.SELF_HOST
      ? "pnpm build && pnpm start"
      : 'pnpm migrate --persist-to "$TEST_STATE" && pnpm build && pnpm preview --host 127.0.0.1',
    env: { DATABASE_PATH: ":memory:", TEST_STATE: testState },
    reuseExistingServer: false,
    url: "http://localhost:4173",
  },
});
