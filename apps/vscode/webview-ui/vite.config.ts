import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "url";
import { readFileSync } from "fs";

// The extension's version, from its package.json: bumped by `npm run package`, shown in the header.
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    // Honour the harness-assigned port when present (preview tooling sets PORT),
    // otherwise pin to 5174 so the dev URL stays stable across restarts.
    port: process.env.PORT ? Number(process.env.PORT) : 5174,
    strictPort: true,
  },
  build: {
    outDir: "../out/webview",
    rollupOptions: {
      output: {
        entryFileNames: "index.js",
        assetFileNames: "index.[ext]",
      },
    },
  },
});
