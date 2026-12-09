// The plugin's main thread: the code that runs in Figma's sandbox and talks to
// the `figma` API. One plain script, `code.js`, no DOM and no imports at run
// time. Left unminified so a Community reviewer can read what ships.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { ALIASES } from './build/shared-sources.mjs';
import { manifestPlugin } from './build/vite-plugins.mjs';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const pkg = JSON.parse(readFileSync(here('./package.json'), 'utf8')) as { version: string };

export default defineConfig({
  publicDir: false,
  plugins: [manifestPlugin({ manifestPath: here('./manifest.json'), outDir: here('./dist') })],
  resolve: { alias: ALIASES },
  define: { __PLUGIN_VERSION__: JSON.stringify(pkg.version) },
  build: {
    outDir: here('./dist'),
    emptyOutDir: false,
    // The sandbox runs modern JS but not everything a current target emits.
    target: 'es2017',
    minify: false,
    lib: {
      entry: here('./src/main/index.ts'),
      formats: ['iife'],
      name: 'VarcanvasPlugin',
      fileName: () => 'code.js',
    },
  },
});
