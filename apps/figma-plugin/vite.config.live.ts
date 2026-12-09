// Bundles test/live/writeback.live.ts into one script that can be pasted into Figma (figma_execute).
// Not part of the plugin's build.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { ALIASES } from './build/shared-sources.mjs';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  publicDir: false,
  resolve: { alias: ALIASES },
  build: {
    outDir: here('./.generated/live'),
    emptyOutDir: true,
    target: 'es2017',
    minify: true,
    lib: { entry: here('./test/live/writeback.live.ts'), formats: ['iife'], name: 'VarcanvasLive', fileName: () => 'writeback.live.js' },
  },
});
