// ── App version ───────────────────────────────────────────────────────────
// The version of the app being built, from its package.json: Vite puts it in as
// `__APP_VERSION__` (vite.config.ts). The VS Code extension bumps it on every
// `npm run package`, so it never needs editing here. Empty where nothing defines
// it (a test run that does not load the Vite config).

declare const __APP_VERSION__: string | undefined;

export const VERSION = typeof __APP_VERSION__ === 'string' ? `v${__APP_VERSION__}` : '';
