// Where the code the plugin shares with the other products lives.
//
// The plugin imports it by stable package-style names (`@varcanvas/ui/...`),
// never by a path into another app. Today those names point at the folders the
// code still sits in; when VAR-115 moves it into `packages/*`, this file is the
// only thing that changes (or the aliases give way to real workspace
// dependencies). `tsconfig.json` mirrors the map for the type checker and a test
// keeps the two in step.
//
// Keep this file free of imports from the app itself: Vite, Vitest and the
// build scripts all read it.

import { fileURLToPath } from 'node:url';

const at = (rel) => fileURLToPath(new URL(rel, import.meta.url));

/** Import name -> folder. Each is compiled into the plugin; none is read at run time. */
export const SHARED = {
  /** React components, canvas utilities, types, shared CSS (`apps/vscode/webview-ui/src`). */
  '@varcanvas/ui':            at('../../vscode/webview-ui/src'),
  /**
   * The token model and its pure logic, with no VS Code or filesystem in it:
   * `tokenParser` (entries, levels, types, set detection) and `lib/*` (columns,
   * converters, theme inference). Only `apps/vscode/src` files that import neither
   * `vscode` nor `fs` may be imported through this name.
   */
  '@varcanvas/token-model':   at('../../vscode/src'),
  /** Design-system sources and the build that turns them into CSS (`design-system`). */
  '@varcanvas/design-system': at('../../../design-system'),
};

/** Fonts the shared stylesheet asks for by absolute URL. Inlined into the UI so nothing loads at run time. */
export const FONTS_DIR = at('../../vscode/webview-ui/public/fonts');

/**
 * Vite / Vitest `resolve.alias`.
 *
 * `@` is how the shared components import their own siblings (`@/lib/utils`);
 * it has to mean the shared UI source, whichever app is compiling it.
 */
export const ALIASES = {
  '@': SHARED['@varcanvas/ui'],
  ...SHARED,
  '/fonts': FONTS_DIR,
};

/** Packages that must exist once in the bundle, however many `node_modules` the sources sit under. */
export const DEDUPE = ['react', 'react-dom', '@xyflow/react', 'clsx', 'tailwind-merge', 'culori', 'lucide-react'];
