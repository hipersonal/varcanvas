import { describe, expect, it, vi } from 'vitest';
import { createRouter } from '../../src/main/router';
import type { VariablesReader } from '../../src/main/variables/api';
import { FakeFigma } from '../support/fakeFigma';
import { addCollection, addVariable, ID, loadVarcanvasSubset } from '../support/fixtures';

// Compile-time: the fake must be usable wherever the plugin reads variables.
const _reader = (f: FakeFigma): VariablesReader => f.variables;
void _reader;

describe('FakeFigma — variables', () => {
  it('creates a collection with one default mode, and variables with a value in every mode', async () => {
    const f = new FakeFigma();
    const c = addCollection(f, 'Tiers', ['light', 'dark']);
    const v = addVariable(f, c, 'brand/500', 'COLOR');
    expect(c.modes.map(m => m.name)).toEqual(['light', 'dark']);
    expect(c.defaultModeId).toBe(c.modes[0].modeId);
    expect(Object.keys(v.valuesByMode)).toEqual(c.modes.map(m => m.modeId));
    expect(c.variableIds).toEqual([v.id]);
    expect(await f.variables.getVariableByIdAsync(v.id)).toBe(v);
    expect(await f.variables.getVariableByIdAsync('VariableID:nope')).toBeNull();
  });

  it('lists in creation order and filters by type', async () => {
    const f = new FakeFigma();
    const c = addCollection(f, 'C');
    const a = addVariable(f, c, 'a', 'FLOAT', 1);
    const b = addVariable(f, c, 'b', 'STRING', 'x');
    expect((await f.variables.getLocalVariablesAsync()).map(v => v.id)).toEqual([a.id, b.id]);
    expect((await f.variables.getLocalVariablesAsync('STRING')).map(v => v.id)).toEqual([b.id]);
  });

  it('hands out copies, so code under test cannot change a value by mutating what it read', () => {
    const f = new FakeFigma();
    const v = addVariable(f, addCollection(f, 'C'), 'c', 'COLOR', { r: 1, g: 0, b: 0, a: 1 });
    const read = v.valuesByMode as Record<string, { r: number }>;
    Object.values(read)[0].r = 0.5;
    expect((Object.values(v.valuesByMode)[0] as { r: number }).r).toBe(1);
  });

  describe('setValueForMode', () => {
    const setup = () => {
      const f = new FakeFigma();
      const c = addCollection(f, 'C', ['light', 'dark']);
      const color = addVariable(f, c, 'color', 'COLOR');
      const other = addVariable(f, c, 'other', 'COLOR');
      const size = addVariable(f, c, 'size', 'FLOAT');
      return { f, c, color, other, size, mode: c.modes[0].modeId };
    };

    it('takes a value of the variable\'s type', () => {
      const { color, size, mode } = setup();
      color.setValueForMode(mode, { r: 0, g: 1, b: 0, a: 1 });
      size.setValueForMode(mode, 8);
      expect(color.valuesByMode[mode]).toEqual({ r: 0, g: 1, b: 0, a: 1 });
      expect(size.valuesByMode[mode]).toBe(8);
    });

    it('refuses the wrong type and a mode the collection does not have', () => {
      const { size, color, mode } = setup();
      expect(() => size.setValueForMode(mode, 'x' as never)).toThrow(/Mismatched/);
      expect(() => color.setValueForMode('9:9', { r: 0, g: 0, b: 0, a: 1 })).toThrow(/mode with id 9:9/);
    });

    it('refuses a colour channel outside 0 to 1 (OBSERVED)', () => {
      const { color, mode } = setup();
      expect(() => color.setValueForMode(mode, { r: 1.2, g: 0, b: 0, a: 1 })).toThrow();
    });

    it('takes an alias to a variable of the same type, and refuses others (OBSERVED)', () => {
      const { color, other, size, mode } = setup();
      color.setValueForMode(mode, { type: 'VARIABLE_ALIAS', id: other.id });
      expect(color.valuesByMode[mode]).toEqual({ type: 'VARIABLE_ALIAS', id: other.id });
      expect(() => color.setValueForMode(mode, { type: 'VARIABLE_ALIAS', id: size.id })).toThrow(/Mismatched/);
      expect(() => color.setValueForMode(mode, { type: 'VARIABLE_ALIAS', id: 'VariableID:nope' })).toThrow(/does not exist/);
    });

    it('silently ignores an alias that would close a cycle, or point at itself: no error, no change (OBSERVED)', () => {
      const { color, other, mode } = setup();
      color.setValueForMode(mode, { r: 1, g: 0, b: 0, a: 1 });
      other.setValueForMode(mode, { type: 'VARIABLE_ALIAS', id: color.id });
      expect(() => color.setValueForMode(mode, { type: 'VARIABLE_ALIAS', id: other.id })).not.toThrow();
      expect(() => color.setValueForMode(mode, { type: 'VARIABLE_ALIAS', id: color.id })).not.toThrow();
      expect(color.valuesByMode[mode]).toEqual({ r: 1, g: 0, b: 0, a: 1 });
    });
  });

  describe('modes', () => {
    it('refuses a mode beyond the plan\'s limit (OBSERVED: "Limited to 1 modes only" on a free file)', () => {
      const f = new FakeFigma();
      f.variables.maxModes = 1;
      const c = addCollection(f, 'C');
      expect(() => c.addMode('dark')).toThrow(/Limited to 1 modes only/);
    });

    it('adds a mode holding a copy of the default mode\'s values (ASSUMED behaviour)', () => {
      const f = new FakeFigma();
      const c = addCollection(f, 'C');
      const v = addVariable(f, c, 'n', 'FLOAT', 7);
      const dark = c.addMode('dark');
      expect(v.valuesByMode[dark]).toBe(7);
      c.renameMode(dark, 'night');
      expect(c.modes.map(m => m.name)).toEqual(['Mode 1', 'night']);
      c.removeMode(dark);
      expect(Object.keys(v.valuesByMode)).toEqual([c.defaultModeId]);
    });
  });

  describe('removal', () => {
    it('removes a variable from the list, leaves aliases to it dangling, and still hands out its handle by id (OBSERVED)', async () => {
      const f = new FakeFigma();
      const c = addCollection(f, 'C');
      const target = addVariable(f, c, 't', 'FLOAT', 1);
      const user = addVariable(f, c, 'u', 'FLOAT');
      user.setValueForMode(c.defaultModeId, { type: 'VARIABLE_ALIAS', id: target.id });
      target.remove();
      expect(c.variableIds).toEqual([user.id]);
      expect(user.valuesByMode[c.defaultModeId]).toEqual({ type: 'VARIABLE_ALIAS', id: target.id });
      expect((await f.variables.getLocalVariablesAsync()).map(v => v.id)).toEqual([user.id]);
      // A deleted variable is still readable by id: existence is decided by the local list.
      expect((await f.variables.getVariableByIdAsync(target.id))?.id).toBe(target.id);
    });

    it('removes a collection with its variables', async () => {
      const f = new FakeFigma();
      const c = addCollection(f, 'C');
      addVariable(f, c, 'a', 'FLOAT');
      c.remove();
      expect(await f.variables.getLocalVariableCollectionsAsync()).toEqual([]);
      expect(await f.variables.getLocalVariablesAsync()).toEqual([]);
    });
  });

  it('creates an alias by id without checking it exists; setting a bad one is what throws (OBSERVED)', async () => {
    const f = new FakeFigma();
    const v = addVariable(f, addCollection(f, 'C'), 'a', 'FLOAT');
    expect(await f.variables.createVariableAliasByIdAsync(v.id)).toEqual({ type: 'VARIABLE_ALIAS', id: v.id });
    const ghost = await f.variables.createVariableAliasByIdAsync('VariableID:nope');
    expect(ghost).toEqual({ type: 'VARIABLE_ALIAS', id: 'VariableID:nope' });
    expect(() => v.setValueForMode(Object.keys(v.valuesByMode)[0], ghost)).toThrow(/does not exist/);
  });
});

describe('FakeFigma — the real file\'s subset', () => {
  it('loads with the ids, modes and aliases of the real file', async () => {
    const f = new FakeFigma();
    loadVarcanvasSubset(f);
    expect((await f.variables.getLocalVariableCollectionsAsync()).map(c => c.name))
      .toEqual(['Tiers', 'Global', 'Microcopies', 'Spacing', 'Typography-Tokens']);
    const ap = await f.variables.getVariableByIdAsync(ID.actionPrimary);
    expect(ap?.valuesByMode[ID.light]).toEqual({ type: 'VARIABLE_ALIAS', id: ID.brand500 });
    expect(ap?.valuesByMode[ID.dark]).not.toEqual(ap?.valuesByMode[ID.light]);
    expect((await f.variables.getVariableByIdAsync(ID.easing))?.resolvedType).toBe('EASING');
  });

  it('can be written to like the real thing: renaming keeps the id, so aliases survive', async () => {
    const f = new FakeFigma();
    loadVarcanvasSubset(f);
    const v = (await f.variables.getVariableByIdAsync(ID.brand500))!;
    v.name = 'tokenator/primitive/brand-main';
    expect((await f.variables.getVariableByIdAsync(ID.brand500))?.name).toBe('tokenator/primitive/brand-main');
    expect((await f.variables.getVariableByIdAsync(ID.actionPrimary))?.valuesByMode[ID.light])
      .toEqual({ type: 'VARIABLE_ALIAS', id: ID.brand500 });
  });
});

describe('FakeFigma — plugin data', () => {
  it('stores per namespace and key, and an empty value removes the key', () => {
    const f = new FakeFigma();
    f.root.setSharedPluginData('varcanvas', 'columns', '[1]');
    f.root.setSharedPluginData('varcanvas', 'sort', 'alpha');
    f.root.setSharedPluginData('other', 'columns', 'x');
    expect(f.root.getSharedPluginData('varcanvas', 'columns')).toBe('[1]');
    expect(f.root.getSharedPluginDataKeys('varcanvas')).toEqual(['columns', 'sort']);
    f.root.setSharedPluginData('varcanvas', 'sort', '');
    expect(f.root.getSharedPluginDataKeys('varcanvas')).toEqual(['columns']);
    expect(f.root.getSharedPluginData('varcanvas', 'sort')).toBe('');
  });

  it('refuses an entry over 100 kB', () => {
    const f = new FakeFigma();
    expect(() => f.root.setSharedPluginData('varcanvas', 'big', 'x'.repeat(100 * 1024 + 1))).toThrow(/100 kB/);
    expect(() => f.root.setSharedPluginData('varcanvas', 'ok', 'x'.repeat(100 * 1024))).not.toThrow();
  });
});

describe('FakeFigma — the router against its host', () => {
  it('answers ready with the file name, and records a resize and a close', async () => {
    const f = new FakeFigma();
    f.root.name = 'My file';
    const router = createRouter(f.hostApi(), '9.9.9');
    f.ui.onmessage = m => { void router.handle(m); };
    f.ui.receive({ type: 'ready', protocol: 1 });
    // The remembered preferences are read before it answers.
    await vi.waitFor(() => expect(f.ui.posted[0]).toEqual({ type: 'init', protocol: 1, pluginVersion: '9.9.9', fileName: 'My file', editorType: 'figma' }));
    f.ui.receive({ type: 'resize', width: 1000, height: 700 });
    expect(f.ui.size).toEqual({ width: 1000, height: 700 });
    f.ui.receive({ type: 'close' });
    expect(f.closed).toBe(true);
  });
});
