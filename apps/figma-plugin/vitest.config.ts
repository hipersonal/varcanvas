import { defineConfig } from 'vitest/config';
import { ALIASES, DEDUPE, SHARED } from './build/shared-sources.mjs';

export default defineConfig({
  // `dedupe` is what keeps the shared sources (which sit under another app's
  // node_modules) on the plugin's one copy of React, as in the bundle.
  resolve: { alias: ALIASES, dedupe: DEDUPE },
  test: {
    globals: true,
    environment: 'jsdom',
    // The same jsdom stand-ins for ResizeObserver and friends that the shared
    // components' own tests use.
    setupFiles: [`${SHARED['@varcanvas/ui']}/test-setup.ts`],
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
