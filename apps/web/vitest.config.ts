import { defineConfig } from "vitest/config";
import { highlight } from "./highlight";

export default defineConfig({
  plugins: [highlight],
  test: { include: ["src/**/*.test.ts"] },
});
