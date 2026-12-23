import { defineConfig } from "vite";
import { highlight } from "./highlight";
export default defineConfig({
  build: { copyPublicDir: false, outDir: "dist/node", ssr: "src/worker.ts" },
  plugins: [highlight],
});
