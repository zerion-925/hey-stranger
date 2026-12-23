import { defineConfig } from "vite";
export default defineConfig({
  build: { copyPublicDir: false, outDir: "dist/node", ssr: "src/worker.ts" },
});
