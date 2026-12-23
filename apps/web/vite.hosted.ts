import { copyFileSync } from "node:fs";
import { defineConfig } from "vite";
import metadata from "../../packages/auth/package.json" with { type: "json" };

const file = "dist/client/hey-stranger.js";
export default defineConfig({
  build: {
    copyPublicDir: false,
    emptyOutDir: false,
    lib: {
      entry: "src/hosted.ts",
      fileName: () => "hey-stranger.js",
      formats: ["iife"],
      name: "HeyStrangerScript",
    },
    outDir: "dist/client",
  },
  plugins: [
    {
      name: "versioned-script",
      writeBundle() {
        copyFileSync(file, `dist/client/hey-stranger-${metadata.version}.js`);
      },
    },
  ],
});
