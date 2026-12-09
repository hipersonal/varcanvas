# Undo probe: does Figma's own undo cover variable writes?

**Result (2026-10-19, a scratch file, Figma Desktop): yes.** See "Results" at the end. The decision to use Figma's own undo stands, with the rules below.

**Decision (project):** the plugin relies on **Figma's own undo**, not an undo stack of its own. Every canvas edit is written at once and closed with `figma.commitUndo()`, so one edit is one step of Figma's history; the plugin's Undo calls `figma.triggerUndo()`, and ⌘Z / ⌘⇧Z in Figma work as they do for anything else, the canvas following through change detection.

That rests on the typings, which describe `commitUndo` / `triggerUndo` with **nodes** as the example. Whether the same holds for **variables** is not documented, so this probe checks it before the write-back (VAR-210) is built on it.

## Run it in a scratch file, never a real design file

`triggerUndo` reverts to the last commit. If variable writes were *not* on the history, it would revert the designer's own last action instead. The probe also creates and deletes a collection. Open a new empty Figma file, make sure the figma-console bridge is connected to it, and run the script below against it (`figma_execute` with that file's `fileKey`, timeout 30 s).

```js
const out = [];
const tick = () => new Promise(r => setTimeout(r, 250));
const col = figma.variables.createVariableCollection('__undo_probe__');
const mode = col.defaultModeId;
const a = figma.variables.createVariable('a', col, 'FLOAT');
const read = async (v) => { const x = await figma.variables.getVariableByIdAsync(v.id); return x ? x.valuesByMode[mode] : 'GONE'; };
const step = async (label, fn) => { fn(); await tick(); out.push([label, await read(a)]); };

// 1. Three committed edits, undone one at a time. Expect 3, then 2, then 1.
a.setValueForMode(mode, 1); figma.commitUndo();
a.setValueForMode(mode, 2); figma.commitUndo();
a.setValueForMode(mode, 3); figma.commitUndo();
out.push(['three commits: value', await read(a)]);
await step('undo 1', () => figma.triggerUndo());
await step('undo 2', () => figma.triggerUndo());

// 2. Two writes, one commit: one step. Expect 1 and name "a" after one undo.
a.setValueForMode(mode, 20); a.name = 'a-renamed'; figma.commitUndo();
await step('batch applied', () => {});
await step('undo batch', () => figma.triggerUndo());
out.push(['name after undo batch', (await figma.variables.getVariableByIdAsync(a.id))?.name]);

// 3. Writes with no commit, then one undo. Typings suggest: all reverted.
a.setValueForMode(mode, 30); a.setValueForMode(mode, 31);
await step('undo uncommitted', () => figma.triggerUndo());

// 4. Create and delete, then undo each.
figma.commitUndo();
const b = figma.variables.createVariable('b', col, 'FLOAT'); figma.commitUndo();
out.push(['b exists', !!(await figma.variables.getVariableByIdAsync(b.id))]);
figma.triggerUndo(); await tick();
out.push(['b after undo create', !!(await figma.variables.getVariableByIdAsync(b.id))]);
const c = figma.variables.createVariable('c', col, 'FLOAT');
c.setValueForMode(mode, { type: 'VARIABLE_ALIAS', id: a.id }); figma.commitUndo();
a.remove(); figma.commitUndo(); await tick();
out.push(['alias value after deleting its target', await read(c)]);
figma.triggerUndo(); await tick();
out.push(['a restored by undo', !!(await figma.variables.getVariableByIdAsync(a.id)), 'c value', await read(c)]);

// 5. Does an undo raise any event we could hear? (Only node/style events exist; this just records.)
col.remove();
return out;
```

## What to record, and what each answer decides

| Question | Expected if it works | If not |
|---|---|---|
| Are variable writes on the history at all (case 1)? | 3, then 2, then 1 | **Stop.** Fall back to the plugin's own inverse-write undo; revisit the decision |
| One `commitUndo` after several writes is one step (case 2) | one undo reverts value and name | multi-write edits (a generated ramp) cannot be one step; each write is committed alone |
| Writes never committed (case 3) | all reverted by one undo | note what survives; the plugin always commits, so low impact |
| Create and delete are undoable (case 4) | `b` gone after undoing create; `a` back after undoing delete | deletes need a confirmation and cannot lean on undo |
| What an alias to a deleted variable reads as (case 4) | a dangling alias, or the value it resolved to | sets what the canvas shows after a delete |
| Does undoing a delete restore **ids** (the alias to `a` works again) | `c` aliases `a` again | an undone delete breaks aliases: tell the user, or refuse deletes of aliased variables |

Also record the Figma version, and paste the returned array into `docs/fake-gaps.md` as observed behaviour, updating `FakeFigma` and `test/main/fakeUndo.test.ts` in the same change.

## By hand, with the dev plugin open (cannot be scripted)

1. Edit a variable on the canvas, then press ⌘Z with focus on the Figma canvas: the value reverts and the plugin's canvas follows within about two seconds.
2. Press ⌘⇧Z: the edit comes back and the canvas follows.
3. With focus **inside the plugin window**, press ⌘Z. Note whether Figma receives it. If it does not, the plugin needs its own Undo button calling `triggerUndo`, and **there is no redo to call**: say in the UI that redo is ⌘⇧Z in Figma.
4. Make an edit in the plugin, then a different edit in Figma's own variables panel, then ⌘Z: which one is undone, and is the order right?

## Results (observed 2026-10-19, scratch file, one-mode plan)

| Question | Observed |
|---|---|
| Are variable writes on the history? | **Yes.** Three committed edits (1, 2, 3) undid as 3 → 2 → 1 |
| One `commitUndo` after several writes | **One step.** A value change and a rename undid together |
| Create, rename, delete | All undo. Undoing the creation of a collection removes it too |
| An undone delete | **Comes back with its original id**, value intact, and an alias that pointed at it **works again** |
| Writes never committed, then an undo | **Overshoots**: the pending writes were reverted together with the last committed step (31 went back to 1, skipping 2). In one earlier run an undo with pending writes took the whole collection with it |
| `documentchange` for a variable write, or for an undo of one | **Never fires** (a control, creating a rectangle, fired it). Change detection must poll |

### Rules for the plugin, from these results

1. **Commit after every action**, and a multi-write action (a ramp, a rename that re-links) gets **one** commit at its end.
2. **Never call `triggerUndo` while writes are pending.** With nothing pending it reverts exactly one step.
3. After any undo, **re-read**: handles taken before it are stale, and nothing tells the plugin it happened.
4. **Existence is decided by `getLocalVariablesAsync`, not `getVariableByIdAsync`**: a deleted variable is still readable by id.
5. **Read every write back.** Closing an alias cycle, or aliasing a variable to itself, does **not** throw: the write is silently ignored. Type mismatches, unknown modes, an alias to a variable that does not exist, and a colour channel outside 0 to 1 do throw, so clamp colours before writing.
6. `createVariableAliasByIdAsync` accepts an id that does not exist; the error only comes when the alias is set.
7. A plan can limit a collection to **one mode** (`addMode` throws "Limited to 1 modes only"), so themes may be unavailable on a free file. The plugin must not offer to add a mode it cannot add.

### Not covered

- **Redo.** The plugin API has none. Figma's ⌘⇧Z redoes, and the plugin follows by polling.
- **Cross-run behaviour.** The bridge runs each call as its own plugin run; the real plugin is one long run. These results are within one run. Check the by-hand list below in the dev plugin.
- Multi-mode behaviour (new-mode values, undo of a mode): the scratch file's plan allows one mode.
- Whether ⌘Z pressed in Figma, with the plugin open, reverts a plugin write (the by-hand items below).
