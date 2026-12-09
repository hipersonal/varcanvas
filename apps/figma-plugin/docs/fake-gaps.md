# The fake `figma` API: what it knows and what it guesses

`test/support/fakeFigma.ts` stands in for the parts of the `figma` global the plugin uses, so the adapter, change detection and write-back can be built against tests. It is only as good as what has been **observed in real Figma**. This file keeps the two apart. Anything under "Assumed" is a guess: a test that passes only because of it proves nothing about Figma, and the guess should be checked in a scratch file before a ticket depends on it.

## How it stays honest

- Variables and collections `implement` `Pick`s of the real `Variable` / `VariableCollection` types, and the same shapes are what `readSnapshot` reads through (`src/main/variables/api.ts`). The real `figma.variables` is assigned to that interface at compile time (`asReader`). If the typings change, `npm run typecheck` fails.
- The default fixture (`test/fixtures/varcanvas-subset.json`) is **read from a real file**, not invented: 46 variables with real ids, modes, alias chains, and the `TIMING` and `EASING` types.

## Observed (the fake follows these)

Checked in real Figma, either read from the VarCanvas file or probed in a scratch file on 2026-10-19 (`docs/undo-probe.md`).

| Behaviour | Source |
|---|---|
| Every variable has a value for every mode of its collection | real file (0 exceptions in 268 variables) |
| Aliases carry a variable **id**; they can differ per mode, chain up to 4 deep, and cross collections | real file |
| `variableIds` is roughly the variables panel's order and does not account for groups | typings, and the real file |
| `valuesByMode` shapes: `{r,g,b,a}`, number, string, boolean, `{type,easingFunctionCubicBezier}` | real file |
| Only the async read calls work under `documentAccess: "dynamic-page"` | typings (`@deprecated … will throw`) |
| An empty plugin-data value removes the key; one entry may not exceed 100 kB | typings |
| A rename keeps the variable's id | probe: the alias to a renamed variable still resolved |
| A value of the wrong type, an unknown mode, an alias to a variable of another type, an alias to a variable that does not exist, and a colour channel outside 0 to 1 **throw** | probe |
| An alias that would close a cycle, or point at its own variable, **does not throw and is silently not applied** | probe |
| `createVariableAliasByIdAsync` accepts an id that does not exist | probe |
| A deleted variable leaves the local list, but `getVariableByIdAsync` still returns it; aliases to it keep naming the dead id | probe |
| A plan can limit a collection's modes ("Limited to 1 modes only") | probe, on a free file |
| Variable writes are on Figma's undo history; `commitUndo` closes a step; one commit over several writes is one step; with nothing pending `triggerUndo` reverts exactly one step; an undone delete returns with its **original id** and aliases to it work again | probe |
| `triggerUndo` with writes pending **overshoots**: they are reverted together with the last committed step | probe |
| No `documentchange` for a variable write or its undo | probe, with a control |

## Assumed (not observed in real Figma)

| Behaviour | What the fake does | Why it matters |
|---|---|---|
| `addMode` | the new mode copies the default mode's values | what a new theme looks like on the canvas. The scratch file's plan allowed one mode, so this could not be tried |
| An undo with writes pending and **nothing ever committed** | goes back to how the file was opened | low: the plugin always commits |
| How the 100 kB plugin-data limit is counted | value length only | VAR-211 stays well under it, so low risk |
| Undo covers **plugin data** | not modelled (the fake undoes variables only) | whether the saved layout moves with an undo |

## Added for write-back (VAR-210)

- `FakeVariable.remote` is a plain field a test can set, to stand for a library variable. **Assumed:** that Figma refuses (or silently ignores) writes to one. Library variables could not be tried in a scratch file, so the plugin refuses the edit itself before writing.
- `FakeFigma.hostApi()` carries `variables` and `commitUndo`, so the router's edit path runs against the fake end to end.

## Not modelled at all

- **Redo.** The plugin API has none; Figma's own ⌘⇧Z redoes.
- **⌘Z pressed in Figma while the plugin is open**, and runs that outlive one call (the probe's bridge runs each call as its own run).
- **Events and time.** There is no notification for a variable edited in Figma's panel, and none for a plugin write (observed: `documentchange` never fires for variables). The plugin polls, and the fake models time as a manual `tick()` (`FakeFigma.every`), so a test runs the poll when it chooses. How long a real read takes on a large file is not modelled.
- **Library (remote) variables** and `figma.teamLibrary`.
- Scopes, `codeSyntax` and `hiddenFromPublishing` beyond storing them; composed colours; variable groups as objects (the API has only the slash in the name).
- Anything about the document tree, selection, or styles.

## Closing a gap

Each "Assumed" row can be turned into "Observed" with a short script in a **scratch** Figma file (never a real design file: these need writes). Run it with the dev plugin or the figma-console bridge, record the result here, and update the fake and its test in the same change.
