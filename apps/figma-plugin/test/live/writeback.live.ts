// The write-back (VAR-210) run against REAL `figma.variables`, not the fake: the check the unit tests
// cannot make. Not part of `npm test`; it is bundled and run inside Figma by `npm run live:writeback`
// (see README). It makes its own collection, `__live_probe__`, and removes it at the end, so run it in a
// scratch file anyway: it writes to the file's undo history, and `triggerUndo` reverts the last commit.

import { createRouter, type HostApi } from '../../src/main/router';
import { asReader, asWriter } from '../../src/main/variables/api';
import { readSnapshot } from '../../src/main/variables/readSnapshot';
import { snapshotToGraph } from '../../src/shared/variablesToGraph';
import type { Edit, MainMessage } from '../../src/shared/protocol';

type Row = { check: string; ok: boolean; detail?: unknown };

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const COLLECTION = '__live_probe__';

export async function run(): Promise<{ passed: number; failed: number; rows: Row[]; notes: unknown[] }> {
  const rows: Row[] = [];
  const notes: unknown[] = [];
  const check = (name: string, ok: boolean, detail?: unknown) => { rows.push({ check: name, ok, ...(ok ? {} : { detail }) }); };

  let posted: MainMessage[] = [];
  const host: HostApi = {
    post: m => { posted.push(m); },
    resize() {}, saveSize() {}, close() {}, loadPreferences: async () => undefined, savePreferences() {},
    fileName: () => figma.root.name,
    editorType: () => figma.editorType,
    readVariables: () => readSnapshot(asReader(figma.variables)),
    variables: asWriter(figma.variables),
    commitUndo: () => figma.commitUndo(),
    every: () => () => {},                        // no polling: the probe reads when it wants to
  };
  const router = createRouter(host, 'live');
  /** Make an edit through the real router; the refusals it posted, if any. */
  const edit = async (e: Edit): Promise<string[]> => {
    posted = [];
    await router.handle({ type: 'edit', edit: e });
    return posted.flatMap(m => (m.type === 'editFailed' ? [m.message] : []));
  };

  const collection = figma.variables.createVariableCollection(COLLECTION);
  try {
    const light = collection.defaultModeId;
    collection.renameMode(light, 'Light');
    let dark: string | undefined;
    try { dark = collection.addMode('Dark'); } catch (err) { notes.push(`no second mode on this plan: ${String(err)}`); }

    const mk = (name: string, type: VariableResolvedDataType, value: VariableValue) => {
      const v = figma.variables.createVariable(name, collection, type);
      for (const m of collection.modes) { v.setValueForMode(m.modeId, value); }
      return v;
    };
    const red = mk('probe/red', 'COLOR', { r: 1, g: 0, b: 0, a: 1 });
    const size = mk('probe/size', 'FLOAT', 8);
    const label = mk('probe/label', 'STRING', 'hi');
    const btn = mk('probe/btn', 'COLOR', await figma.variables.createVariableAliasByIdAsync(red.id));
    const tint = mk('probe/tint', 'COLOR', { r: 0, g: 0, b: 1, a: 1 });
    figma.commitUndo();

    // ── Read ────────────────────────────────────────────────────────────────────
    const t0 = Date.now();
    const snap = await readSnapshot(asReader(figma.variables));
    notes.push(`read of the whole file: ${Date.now() - t0} ms, ${snap.variables.length} variables`);
    let adapted = snapshotToGraph(snap);
    const cssOf = (id: string) => adapted.index.nameById[id];
    const refresh = async () => { adapted = snapshotToGraph(await readSnapshot(asReader(figma.variables))); };
    const live = async (id: string) => (await figma.variables.getLocalVariablesAsync()).find(v => v.id === id);
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;

    const cRed = cssOf(red.id), cSize = cssOf(size.id), cLabel = cssOf(label.id), cBtn = cssOf(btn.id), cTint = cssOf(tint.id);
    check('adapter names all five probe variables', [cRed, cSize, cLabel, cBtn, cTint].every(Boolean), { cRed, cSize, cLabel, cBtn, cTint });
    const btnToken = adapted.graph.tokens.find(t => t.name === cBtn);
    check('the alias is a ref to red', !!btnToken?.refs.includes(cRed), btnToken?.refs);

    // ── Values ──────────────────────────────────────────────────────────────────
    let errors = await edit({ kind: 'value', name: cRed, value: '#00ff00' });
    let v = await live(red.id);
    const g = v?.valuesByMode[light] as RGBA | undefined;
    check('colour edit lands', errors.length === 0 && !!g && near(g.r, 0) && near(g.g, 1) && near(g.b, 0), { errors, g });
    if (dark) {
      const d = v?.valuesByMode[dark] as RGBA | undefined;
      check('colour edit leaves the other mode alone', !!d && near(d.r, 1) && near(d.g, 0), d);
      await refresh();
      errors = await edit({ kind: 'value', name: cRed, theme: 'Dark', value: '#0000ff' });
      v = await live(red.id);
      const dd = v?.valuesByMode[dark] as RGBA | undefined, ll = v?.valuesByMode[light] as RGBA | undefined;
      check('edit on the Dark card changes Dark only', errors.length === 0 && !!dd && near(dd.b, 1) && !!ll && near(ll.g, 1), { errors, dd, ll });
    }

    await refresh();
    errors = await edit({ kind: 'value', name: cSize, value: '16px' });
    check('number edit lands', errors.length === 0 && (await live(size.id))?.valuesByMode[light] === 16, errors);
    await refresh();
    errors = await edit({ kind: 'value', name: cLabel, value: 'hello' });
    check('string edit lands', errors.length === 0 && (await live(label.id))?.valuesByMode[light] === 'hello', errors);

    // ── Links ───────────────────────────────────────────────────────────────────
    await refresh();
    errors = await edit({ kind: 'value', name: cTint, value: `var(${cRed})` });
    const linked = (await live(tint.id))?.valuesByMode[light] as VariableAlias | undefined;
    check('typing var(--x) makes an alias', errors.length === 0 && linked?.type === 'VARIABLE_ALIAS' && linked.id === red.id, { errors, linked });

    await refresh();
    errors = await edit({ kind: 'unlink', name: cTint });
    const kept = (await live(tint.id))?.valuesByMode[light] as RGBA | undefined;
    check('unlink keeps the resolved colour', errors.length === 0 && !!kept && 'r' in kept && near(kept.g, 1), { errors, kept });

    await refresh();
    errors = await edit({ kind: 'value', name: cSize, value: `var(${cRed})` });
    check('a link between a colour and a number is refused, file unchanged',
      errors.length === 1 && (await live(size.id))?.valuesByMode[light] === 16, errors);
    errors = await edit({ kind: 'value', name: cRed, value: `var(${cBtn})` });
    const redNow = (await live(red.id))?.valuesByMode[light] as RGBA | undefined;
    check('a link that would loop is refused, file unchanged', errors.length === 1 && !!redNow && 'r' in redNow, { errors, redNow });
    errors = await edit({ kind: 'value', name: cSize, value: 'wide' });
    check('a bad number is refused', errors.length === 1, errors);

    // ── Rename, create, duplicate ───────────────────────────────────────────────
    await refresh();
    errors = await edit({ kind: 'rename', name: cRed, newName: `--${COLLECTION}/probe/crimson` });
    const renamed = await live(red.id);
    const btnAfter = (await live(btn.id))?.valuesByMode[light] as VariableAlias | undefined;
    check('rename takes the path a card shows (collection/group/variable)', errors.length === 0 && renamed?.name === 'probe/crimson', { errors, name: renamed?.name });
    check('aliases survive a rename (they point at ids)', btnAfter?.id === red.id, btnAfter);

    await refresh();
    errors = await edit({ kind: 'create', name: 'made', value: '#123456', collection: COLLECTION });
    const made = (await figma.variables.getLocalVariablesAsync()).find(x => x.name === 'made' && x.variableCollectionId === collection.id);
    const modesOk = !!made && collection.modes.every(m => { const c = made.valuesByMode[m.modeId] as RGBA | undefined; return !!c && near(c.r, 0x12 / 255); });
    check('create makes the variable with the value in every mode', errors.length === 0 && modesOk, { errors, made: made?.valuesByMode });

    await refresh();
    errors = await edit({ kind: 'duplicate', name: cSize });
    const copy = (await figma.variables.getLocalVariablesAsync()).find(x => x.name === 'probe/size copy');
    check('duplicate makes a copy with the same value', errors.length === 0 && copy?.valuesByMode[light] === 16, { errors, copy: copy?.name });

    // ── A new collection (VAR-218) ──────────────────────────────────────────────
    await refresh();
    const NEW = `${COLLECTION}_new`;
    const named = async () => (await figma.variables.getLocalVariableCollectionsAsync()).find(c => c.name === NEW);
    try {
      errors = await edit({ kind: 'createCollection', name: NEW });
      const fresh = await named();
      check('create collection makes an empty one-mode collection', errors.length === 0 && !!fresh && fresh.variableIds.length === 0 && fresh.modes.length === 1, { errors, modes: fresh?.modes.length });
      await refresh();
      errors = await edit({ kind: 'createCollection', name: NEW });
      check('a collection with a name already in use is refused', errors.length === 1, errors);
      figma.triggerUndo(); await sleep(400);
      check('one undo removes the new collection', !(await named()));
    } finally {
      (await named())?.remove();
      figma.commitUndo();
    }

    // ── Delete, and undo ────────────────────────────────────────────────────────
    await refresh();
    if (made && copy) {
      errors = await edit({ kind: 'delete', names: [cssOf(made.id), cssOf(copy.id)] });
      const left = new Set((await figma.variables.getLocalVariablesAsync()).map(x => x.id));
      check('delete removes several variables', errors.length === 0 && !left.has(made.id) && !left.has(copy.id), errors);
      figma.triggerUndo(); await sleep(400);
      const back = new Set((await figma.variables.getLocalVariablesAsync()).map(x => x.id));
      check('one undo brings back all of them (one step)', back.has(made.id) && back.has(copy.id), { made: back.has(made.id), copy: back.has(copy.id) });
    }

    await refresh();
    errors = await edit({ kind: 'value', name: cSize, value: '99' });
    check('edit before the undo landed', (await live(size.id))?.valuesByMode[light] === 99, errors);
    figma.triggerUndo(); await sleep(400);
    check('undo reverts exactly that edit', (await live(size.id))?.valuesByMode[light] === 16, (await live(size.id))?.valuesByMode[light]);

    // What Figma does when a variable others alias is deleted: recorded, not asserted.
    await refresh();
    await edit({ kind: 'delete', names: [cssOf(red.id)] });
    notes.push({ 'btn after deleting the variable it aliased': (await live(btn.id))?.valuesByMode[light] ?? 'GONE' });
  } catch (err) {
    check('probe ran to the end', false, err instanceof Error ? `${err.message}\n${err.stack}` : String(err));
  } finally {
    collection.remove();
    figma.commitUndo();
    const gone = !(await figma.variables.getLocalVariableCollectionsAsync()).some(c => c.id === collection.id);
    check('cleanup removed the probe collection', gone);
  }
  return { passed: rows.filter(r => r.ok).length, failed: rows.filter(r => !r.ok).length, rows: rows.filter(r => !r.ok).concat(rows.filter(r => r.ok)), notes };
}
