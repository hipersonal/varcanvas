# var(anvas for Figma

The token graph canvas, running inside a Figma plugin. This folder is the scaffold (VAR-206, with the bundling groundwork of VAR-203): it builds the plugin, reads the file's variables onto the shared canvas (VAR-208), and talks to Figma. Edits are written back to the file (VAR-210).

Written for a **Figma Community** listing: no network access, no extra permissions, one HTML file, readable main-thread code.

## Run it

```bash
cd apps/figma-plugin
npm install            # independent install, like webview-ui (see "Install" below)
npm run build          # tokens -> UI -> main thread -> checks; output in dist/
npm run dev            # same, rebuilding on change
npm run dev:ui         # the UI alone in a browser tab (no Figma), http://localhost:5175
npm test               # unit tests
npm run typecheck      # UI (with the shared sources) and main thread
BENCH=1 npx vitest run test/perf.bench.test.ts --disable-console-intercept   # cost of the data pipeline by file size (100 to 10,000 variables)
npm run live:writeback   # bundles the write-back probe for real Figma (.generated/live/writeback.live.js); see docs/qa-checklist.md
```

From the repo root the same four are `npm run dev:figma`, `build:figma`, `typecheck:figma` and `test:figma`.

Load it in Figma Desktop: **Plugins > Development > Import plugin from manifest**, and choose `apps/figma-plugin/dist/manifest.json`.

## What gets compiled into the plugin

A Figma plugin is two files, and everything shared is folded into them at build time. Nothing is read at run time.

```
design-system/tokens/*.json ──(build-tokens.mjs --out)──► .generated/tokens.css ─┐
apps/vscode/webview-ui/src  (components, utils, types, css)  ─ @varcanvas/ui ────┼─► dist/ui.html
apps/vscode/src (tokenParser, lib/)  ─ @varcanvas/token-model ───────────┤   (one file: script,
src/ui, src/shared          (this plugin's own code)  ───────────────────────────┘    styles, fonts inlined)

src/main + src/shared  ──────────────────────────────────────────────────────────────► dist/code.js
manifest.json (validated) ───────────────────────────────────────────────────────────► dist/manifest.json
```

- **Design system.** `npm run tokens:build` runs the same `design-system/build-tokens.mjs` the VS Code app uses, with `--out` pointing at this app's `.generated/tokens.css`. The plugin compiles the design system into itself; it never reads another product's copy.
- **Shared code.** The plugin imports it as `@varcanvas/ui/...` and `@varcanvas/token-model/...`, never by a path into another app. [`build/shared-sources.mjs`](build/shared-sources.mjs) is the **one place** that says where those names point. When VAR-115 moves the code into `packages/*`, only that file (and the mirrored `paths` in `tsconfig.json`) changes. A test fails if the two disagree or a folder is missing.
- **One React.** Shared files sit under another app's `node_modules`, so Vite's `resolve.dedupe` keeps React, React Flow and friends to a single copy in the bundle.
- **One file.** `vite.config.ui.ts` emits an IIFE with all assets inlined; [`build/html.mjs`](build/html.mjs) then writes script and stylesheet into the HTML, because Figma loads `ui` as a single document. Fonts the shared CSS asks for (JetBrains Mono) are inlined as data URIs.

## Layout

| Path | What it is |
|---|---|
| `manifest.json` | Plugin manifest, validated by `build/manifest.mjs` |
| `src/main/` | Main thread (Figma sandbox, no DOM). `router.ts` holds the logic against a small `HostApi`, so it is testable; `index.ts` is the only file that touches `figma` |
| `src/ui/` | The UI iframe: React entry, bridge to the main thread, Figma theme hook, sample graph |
| `src/main/variables/write.ts` | Applies an edit to the variables: checks it first, writes, reads it back, closes one undo step. Against a `VariablesWriter`, so it runs on the fake |
| `src/main/sync.ts` | The watch on the file: reads, fingerprints, sends the graph only when it changed, and never echoes the plugin's own writes (`publish()`) |
| `src/shared/protocol.ts` | The messages between the two halves, with runtime guards: the handshake, window control and the file's graph. Grows into the full host protocol in VAR-207 |
| `src/ui/graphToCanvas.ts` | The graph as the nodes and edges the shared canvas draws, built from the same layout, edge and variant pieces the VS Code app uses |
| `build/` | Shared-source map, HTML inliner, manifest validator, dist verifier, Vite plugins |
| `src/shared/variableSnapshot.ts` | A plain-data picture of the file's variables (and its fingerprint), so what to draw and what changed can be decided and tested without Figma |
| `src/main/variables/` | `readSnapshot` and the narrow slice of the Plugin API it reads through; the real API and the fake are both checked against it |
| `test/` | Unit tests for all of the above. `test/main` and `test/support` hold the main-thread tests and the fake `figma` API |
| `manifest.json` `menu` | The plugin's commands: **Open canvas**, and **Reset window size** (forgets the remembered size and opens at the default). `src/main/index.ts` reads `figma.command` |
| `src/ui/ResizeHandle.tsx` | The corner grip that resizes the plugin window (a Figma plugin window has none of its own); the main thread clamps the size and remembers it |
| `docs/` | `fake-gaps.md` (what the fake knows versus guesses) and `qa-checklist.md` (what only real Figma can confirm) |

## Community requirements this commits to

Enforced by `build/manifest.mjs` and `build/verify-dist.mjs`, which fail the build:

- `documentAccess: "dynamic-page"`, and every Figma call on a page goes through the async API.
- `networkAccess.allowedDomains: ["none"]`. Any other value needs a written `reasoning`. The built UI is scanned for anything that would load from outside: scripts, stylesheets, images, CSS `url()` and `@import`.
- No `enableProposedApi`, no permissions, no capabilities.
- `code.js` is **not minified**, so a reviewer can read it.
- `manifest.json` has **no `id` yet**: Figma assigns it when the plugin is first published. Add it then (see [docs/community-listing.md](docs/community-listing.md)).

## Install

This app is excluded from the root workspaces (`"!apps/figma-plugin"` in the root `package.json`) and has its own `package-lock.json`, the way `apps/vscode/webview-ui` does. The reason is React: the root hoists React 19 (a peer of `@testing-library/react`), while the shared components are written and tested against 18, and mixing the two breaks rendering. Moving the shared code into `packages/*` (VAR-115) is the moment to put everything on one version and bring the plugin back into the workspaces.

`vitest` is not declared here: the one at the repo root is used, as for `webview-ui`. Declaring it makes `npm install` crash in npm's peer resolver.

## Known gaps

- **Inter is not bundled.** The VS Code webview loads Inter from Google Fonts, which a no-network plugin cannot. The UI falls back to the system sans-serif until a decision is made on adding Inter (OFL) as an inlined font. JetBrains Mono is bundled.
- **Edits are written to the file at once** (VAR-210): there is no Save. A value or name edited on a card, a line drawn or cut, and Duplicate, Delete and New variable each change the variable and are one step of Figma's own undo (⌘Z in Figma; the plugin cannot redo, so ⌘⇧Z in Figma does). A refused edit says why and changes nothing. The canvas redraws from the file after each edit, never ahead of it. **Reordering is not offered**: the Plugin API cannot change the order of variables. It watches the file (VAR-209): the Plugin API has no event for a variable changing, so it polls every 1.5 s and redraws only when the variables differ from what it last sent. Outside Figma (`npm run dev:ui`) it is a read-only preview with a small sample.
- **A mode that has the same value as the base is not drawn as a second card;** one that differs is, under the first, with a chip. The sidebar lists Figma's variable types only: the Source of Truth, files, folders, converters and settings of the VS Code app have no meaning here and are not drawn (VAR-212).
- **Not yet run in Figma Desktop.** The built UI was exercised in a browser with the Figma message protocol simulated, and the main thread through its tests, but the plugin has not been loaded into Figma itself.
