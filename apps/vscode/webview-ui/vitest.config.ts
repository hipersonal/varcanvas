import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  // Mirrors vite.config.ts — without it any test that reaches a component
  // importing '@/lib/utils' (base-node, base-handle) fails to resolve.
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globals:     true,
    environment: 'jsdom',
    setupFiles:  ['./src/test-setup.ts'],
    // .ts as well as .tsx — utils (colour maths, token loading) are plain
    // modules and their tests have no JSX to justify the .tsx extension.
    include:     ['src/**/*.test.{ts,tsx}'],
  },
});