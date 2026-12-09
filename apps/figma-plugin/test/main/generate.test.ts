// Generated sets and colours in Figma (VAR-46, VAR-183): a shades set, a spacing scale and a colour modifier
// written as plain variables, each keeping how it was made.
import { describe, expect, it } from 'vitest';
import type { Edit, GeneratorRecord } from '../../src/shared/protocol';
import { fingerprintSnapshot, GENERATOR_KEY, PLUGIN_DATA_NAMESPACE } from '../../src/shared/variableSnapshot';
import { snapshotToGraph } from '../../src/shared/variablesToGraph';
import { applyEdit, type EditResult } from '../../src/main/variables/write';
import { readSnapshot } from '../../src/main/variables/readSnapshot';
import { generatorsOf } from '../../src/main/sync';
import { FakeFigma } from '../support/fakeFigma';
import { addCollection, addVariable } from '../support/fixtures';

async function edit(f: FakeFigma, change: Edit): Promise<EditResult> {
  const snapshot = await readSnapshot(f.variables);
  return applyEdit(change, { variables: f.variables, snapshot, adapted: snapshotToGraph(snapshot), commitUndo: () => f.commitUndo() });
}
const print = async (f: FakeFigma) => fingerprintSnapshot(await readSnapshot(f.variables));
const failure = (r: EditResult) => (r.ok ? '' : r.message);
const local = (f: FakeFigma) => f.variables.getLocalVariablesAsync();
const named = async (f: FakeFigma, name: string) => (await local(f)).find(v => v.name === name);
const rgba = (v: VariableValue | undefined) => v as RGBA;

const SHADES: GeneratorRecord = { kind: 'shades', seedColour: '#1683ff', params: { steps: 3 } };
const SPACING: GeneratorRecord = { kind: 'spacing', params: { base: 4 } };
const steps = (...pairs: Array<[number, string]>) => pairs.map(([step, value]) => ({ step, value }));

/** A file with one collection of two modes, light (the default) and dark. */
function themed() {
  const f = new FakeFigma();
  const c = addCollection(f, 'Colours', ['Light', 'Dark']);
  const [light, dark] = c.modes.map(m => m.modeId);
  f.markOpened();
  return { f, c, light, dark };
}

describe('a generated set', () => {
  it('is made as variables named prefix/step, with the value in every mode, and is a set on the canvas', async () => {
    const { f, light, dark } = themed();
    const r = await edit(f, { kind: 'createSet', prefix: 'shade-brand', collection: 'Colours', steps: steps([50, '#eef5ff'], [500, '#1683ff'], [900, '#00204a']), generator: SHADES });
    expect(r).toEqual({ ok: true });
    const v500 = (await named(f, 'shade-brand/500'))!;
    expect(v500.resolvedType).toBe('COLOR');
    expect(rgba(v500.valuesByMode[light]).b).toBeCloseTo(1);
    expect(v500.valuesByMode[dark]).toEqual(v500.valuesByMode[light]);
    const graph = snapshotToGraph(await readSnapshot(f.variables)).graph;
    expect(graph.collections.map(c => c.prefix)).toContain('--shade-brand');
  });

  it('keeps transparency: an 8-digit hex is written with its alpha', async () => {
    const { f, light } = themed();
    await edit(f, { kind: 'createSet', prefix: 'veil', steps: steps([100, '#00000019'], [900, '#000000e6']), generator: SHADES });
    expect(rgba((await named(f, 'veil/100'))!.valuesByMode[light]).a).toBeCloseTo(0x19 / 255);
    expect(rgba((await named(f, 'veil/900'))!.valuesByMode[light]).a).toBeCloseTo(0xe6 / 255);
  });

  it('makes a spacing scale of numbers', async () => {
    const { f, light } = themed();
    await edit(f, { kind: 'createSet', prefix: 'space', steps: steps([1, '4'], [2, '8'], [3, '16']), generator: SPACING });
    const v = (await named(f, 'space/3'))!;
    expect(v.resolvedType).toBe('FLOAT');
    expect(v.valuesByMode[light]).toBe(16);
  });

  it('keeps how it was made on each variable, and hands it to the UI by CSS name', async () => {
    const { f } = themed();
    await edit(f, { kind: 'createSet', prefix: 'shade-brand', steps: steps([50, '#eef5ff'], [500, '#1683ff']), generator: SHADES });
    expect(JSON.parse((await named(f, 'shade-brand/50'))!.getSharedPluginData(PLUGIN_DATA_NAMESPACE, GENERATOR_KEY))).toEqual(SHADES);
    const snapshot = await readSnapshot(f.variables);
    expect(generatorsOf(snapshot, snapshotToGraph(snapshot).index.nameById)).toEqual({ '--shade-brand-50': SHADES, '--shade-brand-500': SHADES });
  });

  it('refuses, writing nothing, a name already taken, steps of mixed types, or no name', async () => {
    const { f, c } = themed();
    addVariable(f, c, 'shade-brand/500', 'COLOR', { r: 0, g: 0, b: 0, a: 1 });
    f.markOpened();
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'createSet', prefix: 'shade-brand', steps: steps([50, '#fff'], [500, '#000']), generator: SHADES }))).toMatch(/already a variable called Colours\/shade-brand\/500/);
    expect(failure(await edit(f, { kind: 'createSet', prefix: 'mixed', steps: steps([1, '#fff'], [2, '8']), generator: SHADES }))).toMatch(/not all of one type/);
    expect(failure(await edit(f, { kind: 'createSet', prefix: '  ', steps: steps([1, '#fff']), generator: SHADES }))).toMatch(/name/);
    expect(await print(f)).toBe(before);
  });

  it('is one undo step', async () => {
    const { f } = themed();
    const before = await print(f);
    await edit(f, { kind: 'createSet', prefix: 'shade-brand', steps: steps([50, '#eef5ff'], [500, '#1683ff']), generator: SHADES });
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });
});

describe('a set made again', () => {
  const black = { r: 0, g: 0, b: 0, a: 1 };
  /** A three-step set, in a group, with a link to its 500. */
  function withSet() {
    const t = themed();
    const ids = [100, 500, 900].map(step => addVariable(t.f, t.c, `brand/blue-${step}`, 'COLOR', black).id);
    const link = addVariable(t.f, t.c, 'action', 'COLOR', { type: 'VARIABLE_ALIAS', id: ids[1] });
    t.f.markOpened();
    return { ...t, ids, link };
  }

  it('updates every variable by its step, adds the new steps beside them, and renames or deletes none', async () => {
    const { f, ids, light, link } = withSet();
    const r = await edit(f, { kind: 'regenerateSet', prefix: '--brand-blue', steps: steps([50, '#f0f8ff'], [100, '#dbeeff'], [500, '#1683ff'], [900, '#00204a']), generator: SHADES });
    expect(r).toEqual({ ok: true });
    const all = await local(f);
    expect(ids.every(id => all.some(v => v.id === id))).toBe(true);
    expect(rgba(all.find(v => v.id === ids[1])!.valuesByMode[light]).b).toBeCloseTo(1);
    const added = (await named(f, 'brand/blue-50'))!;           // named as its siblings are, in their group
    expect(rgba(added.valuesByMode[light]).r).toBeCloseTo(0xf0 / 255);
    expect(link.valuesByMode[light]).toEqual({ type: 'VARIABLE_ALIAS', id: ids[1] });   // the link still holds
    expect(JSON.parse(added.getSharedPluginData(PLUGIN_DATA_NAMESPACE, GENERATOR_KEY))).toEqual(SHADES);
    expect(JSON.parse(all.find(v => v.id === ids[0])!.getSharedPluginData(PLUGIN_DATA_NAMESPACE, GENERATOR_KEY))).toEqual(SHADES);
  });

  it('with fewer steps than the set, gives each variable the nearest one and adds none', async () => {
    const { f, ids, light } = withSet();
    await edit(f, { kind: 'regenerateSet', prefix: '--brand-blue', steps: steps([200, '#ff0000'], [800, '#0000ff']), generator: SHADES });
    const all = await local(f);
    expect(all).toHaveLength(4);
    const red = (id: string) => rgba(all.find(v => v.id === id)!.valuesByMode[light]).r;
    expect([red(ids[0]), red(ids[2])]).toEqual([1, 0]);
  });

  it('from the base card, keeps a step a theme overrides, and moves the ones it does not', async () => {
    const { f, ids, light, dark } = withSet();
    (await f.variables.getVariableByIdAsync(ids[2]))!.setValueForMode(dark, { r: 1, g: 1, b: 1, a: 1 });   // 900 is themed
    f.markOpened();
    await edit(f, { kind: 'regenerateSet', prefix: '--brand-blue', steps: steps([100, '#ff0000'], [500, '#00ff00'], [900, '#0000ff']), generator: SHADES });
    const v = async (id: string) => (await f.variables.getVariableByIdAsync(id))!.valuesByMode;
    expect(rgba((await v(ids[0]))[dark]).r).toBeCloseTo(1);             // unthemed: follows the base
    expect(rgba((await v(ids[2]))[light]).b).toBeCloseTo(1);
    expect((await v(ids[2]))[dark]).toEqual({ r: 1, g: 1, b: 1, a: 1 });  // themed: kept
  });

  it('from a themed card, makes only that mode again', async () => {
    const { f, ids, light, dark } = withSet();
    const { graph } = snapshotToGraph(await readSnapshot(f.variables));
    const theme = graph.themes?.find(t => t !== graph.defaultTheme);
    expect(theme).toBeDefined();
    await edit(f, { kind: 'regenerateSet', prefix: '--brand-blue', theme, steps: steps([100, '#ff0000'], [500, '#ff0000'], [900, '#ff0000']), generator: SHADES });
    const values = (await f.variables.getVariableByIdAsync(ids[1]))!.valuesByMode;
    expect(rgba(values[dark]).r).toBeCloseTo(1);
    expect(values[light]).toEqual(black);
  });

  it('refuses a set with no numbered variables, and a value that does not fit, writing nothing', async () => {
    const { f } = withSet();
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'regenerateSet', prefix: '--nothing', steps: steps([1, '#fff']), generator: SHADES }))).toMatch(/no numbered variables under nothing/);
    expect(failure(await edit(f, { kind: 'regenerateSet', prefix: '--brand-blue', steps: steps([100, '12'], [500, '#fff']), generator: SHADES }))).not.toBe('');
    expect(await print(f)).toBe(before);
  });

  it('is one undo step, what it kept included', async () => {
    const { f } = withSet();
    const before = await print(f);
    await edit(f, { kind: 'regenerateSet', prefix: '--brand-blue', steps: steps([50, '#f0f8ff'], [100, '#dbeeff'], [500, '#1683ff'], [900, '#00204a']), generator: SHADES });
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });
});

describe('a spacing scale made again', () => {
  it('updates the numbers, and adds a step as its siblings are named', async () => {
    const { f, c, light } = themed();
    const ids = [1, 2, 3].map(step => addVariable(f, c, `space/${step}`, 'FLOAT', step * 4).id);
    f.markOpened();
    const r = await edit(f, { kind: 'regenerateSet', prefix: '--space', steps: steps([1, '2'], [2, '4'], [3, '8'], [4, '16']), generator: SPACING });
    expect(r).toEqual({ ok: true });
    const value = async (id: string) => (await f.variables.getVariableByIdAsync(id))!.valuesByMode[light];
    expect([await value(ids[0]), await value(ids[1]), await value(ids[2])]).toEqual([2, 4, 8]);
    const added = (await named(f, 'space/4'))!;
    expect([added.resolvedType, added.valuesByMode[light]]).toEqual(['FLOAT', 16]);
  });
});

describe('a colour modifier', () => {
  it('is worked out in each mode from the source’s value in that mode, and keeps its recipe', async () => {
    const { f, c, light, dark } = themed();
    const brand = addVariable(f, c, 'brand', 'COLOR', { r: 1, g: 0, b: 0, a: 1 });
    brand.setValueForMode(dark, { r: 0, g: 0, b: 1, a: 1 });
    f.markOpened();
    const modifier = 'rgb(from var(--brand) r g b / 40%)';
    expect(await edit(f, { kind: 'createModifier', name: '--brand-subtle', modifier })).toEqual({ ok: true });
    const made = (await named(f, 'brand-subtle'))!;
    expect(made.valuesByMode[light]).toEqual({ r: 1, g: 0, b: 0, a: 0.4 });
    expect(made.valuesByMode[dark]).toEqual({ r: 0, g: 0, b: 1, a: 0.4 });
    expect(JSON.parse(made.getSharedPluginData(PLUGIN_DATA_NAMESPACE, GENERATOR_KEY))).toEqual({ kind: 'modifier', modifier });
  });

  it('follows a link to the source’s colour, and changes a channel', async () => {
    const { f, c, light } = themed();
    const base = addVariable(f, c, 'red', 'COLOR', { r: 200 / 255, g: 0, b: 0, a: 1 });
    addVariable(f, c, 'brand', 'COLOR', { type: 'VARIABLE_ALIAS', id: base.id });
    f.markOpened();
    await edit(f, { kind: 'createModifier', name: 'warmer', modifier: 'rgb(from var(--brand) calc(r + 40) g b)' });
    expect(rgba((await named(f, 'warmer'))!.valuesByMode[light]).r).toBeCloseTo(240 / 255);
  });

  it('can be made from a literal colour', async () => {
    const { f, light } = themed();
    await edit(f, { kind: 'createModifier', name: 'half-black', modifier: 'rgb(from #000000 r g b / 50%)' });
    expect(rgba((await named(f, 'half-black'))!.valuesByMode[light]).a).toBeCloseTo(0.5);
  });

  it('refuses, writing nothing, a source that is not a colour or not there, and text that is not a modifier', async () => {
    const { f, c } = themed();
    addVariable(f, c, 'gap', 'FLOAT', 4);
    f.markOpened();
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'createModifier', name: 'x', modifier: 'rgb(from var(--gap) r g b / 50%)' }))).toMatch(/not a colour/);
    expect(failure(await edit(f, { kind: 'createModifier', name: 'x', modifier: 'rgb(from var(--nope) r g b / 50%)' }))).toMatch(/no variable called nope/);
    expect(failure(await edit(f, { kind: 'createModifier', name: 'x', modifier: 'blue please' }))).toMatch(/could not be read/);
    expect(await print(f)).toBe(before);
  });
});

describe('the recipes, in a plugin with no id', () => {
  it('are kept as shared plugin data, which a development plugin (no manifest id) can use', async () => {
    const { f } = themed();
    // As Figma does without an id: private plugin data throws. Nothing here may touch it.
    expect(await edit(f, { kind: 'createSet', prefix: 'shade-brand', steps: steps([50, '#eef5ff']), generator: SHADES })).toEqual({ ok: true });
    expect((await named(f, 'shade-brand/50'))!.getSharedPluginData(PLUGIN_DATA_NAMESPACE, GENERATOR_KEY)).toBe(JSON.stringify(SHADES));
    await expect(readSnapshot(f.variables)).resolves.toBeDefined();
  });

  it('never stop the variables being read: one Figma will not hand over is left out', async () => {
    const { f, c } = themed();
    const v = addVariable(f, c, 'brand', 'COLOR', { r: 1, g: 0, b: 0, a: 1 });
    v.getSharedPluginData = () => { throw new Error('in getSharedPluginData: refused'); };
    const snapshot = await readSnapshot(f.variables);
    expect(snapshot.variables.find(x => x.name === 'brand')).toMatchObject({ name: 'brand' });
    expect(snapshot.variables.find(x => x.name === 'brand')!.generator).toBeUndefined();
  });
});
