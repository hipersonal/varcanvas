// The plugin's UI: the shared React canvas, bundled into ONE html file.
//
// Figma loads `ui` as a single document, so the build emits an IIFE with its
// dynamic imports folded in, inlines every asset under the size limit, and a
// closing step (build/vite-plugins.mjs) writes script and stylesheet into the
// HTML. `dev:ui` runs the same sources in a normal browser tab for quick work.

import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { ALIASES, DEDUPE } from './build/shared-sources.mjs';
import { inlineUiPlugin } from './build/vite-plugins.mjs';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const stageDir = here('./dist/.ui');
// The plugin's own version, from its package.json, for the shared header (`version.ts`).
const { version } = JSON.parse(readFileSync(here('./package.json'), 'utf8'));

export default defineConfig({
  root: here('./src/ui'),
  // Nothing is served from a public folder: fonts and images are inlined.
  publicDir: false,
  base: './',
  plugins: [react(), tailwindcss(), inlineUiPlugin({ stageDir, outFile: here('./dist/ui.html') })],
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: { alias: ALIASES, dedupe: DEDUPE },
  server: { port: process.env.PORT ? Number(process.env.PORT) : 5175, strictPort: true },
  build: {
    outDir: stageDir,
    emptyOutDir: true,
    target: 'es2020',
    cssCodeSplit: false,
    // Everything goes into the HTML, whatever its size.
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    chunkSizeWarningLimit: 4096,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'ui.js',
        assetFileNames: 'ui.[ext]',
      },
    },
  },
});
