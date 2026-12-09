import { describe, expect, it } from 'vitest';
import { readSnapshot } from '../../src/main/variables/readSnapshot';
import type { SnapVariable, VariableSnapshot } from '../../src/shared/variableSnapshot';
import { snapshotToGraph } from '../../src/shared/variablesToGraph';
import { FakeFigma } from '../support/fakeFigma';
import { ID, loadVarcanvasSubset } from '../support/fixtures';

const fromFixture = async () => {
  const f = new FakeFigma(); loadVarcanvasSubset(f);
  return snapshotToGraph(await readSnapshot(f.variables));
};

describe('snapshotToGraph — the real file\'s subset', () => {
  it('turns modes into themes, the first multi-mode collection\'s default being the base', async () => {
    const { graph } = await fromFixture();
    expect(graph.themes).toEqual(['light', 'dark']);
    expect(graph.defaultTheme).toBe('light');
    expect(graph.activeTheme).toBe('light');
    expect(graph.themeInfo?.map(t => [t.id, t.scheme, t.isDefault])).toEqual([['light', 'light', true], ['dark', 'dark', false]]);
  });

  it('names variables from their paths', async () => {
    const { index } = await fromFixture();
    expect(index.nameById[ID.brand500]).toBe('--tokenator-primitive-brand-500');
    expect(index.nameById['VariableID:60:956']).toBe('--Menu-Core-filters-cat-color');
    expect(index.nameById['VariableID:302:4741']).toBe('--tokenator-objects-connector-connector-color-default-2');
    expect(index.variableIdByName['--blue-500']).toBe(ID.blue500);
  });

  it('draws a row per mode for a multi-mode collection and one base row for a single-mode one', async () => {
    const { graph } = await fromFixture();
    const rows = (n: string) => graph.tokens.filter(t => t.name === n).map(t => t.theme);
    expect(rows('--tokenator-semantic-surface-action-primary')).toEqual(['light', 'dark']);
    expect(rows('--blue-500')).toEqual(['light']);
    expect(rows('--Version')).toEqual(['light']);
  });

  it('references by alias, and the reference can differ per mode', async () => {
    const { graph } = await fromFixture();
    const ap = graph.tokens.filter(t => t.name === '--tokenator-semantic-surface-action-primary');
    expect(ap.find(t => t.theme === 'light')).toMatchObject({ rawValue: 'var(--tokenator-primitive-brand-500)', refs: ['--tokenator-primitive-brand-500'] });
    expect(ap.find(t => t.theme === 'dark')).toMatchObject({ rawValue: 'var(--tokenator-primitive-brand-600)', refs: ['--tokenator-primitive-brand-600'] });
  });

  it('infers levels from alias depth, across collections: Global 0, primitive 1, semantic 2', async () => {
    const { graph } = await fromFixture();
    const level = (n: string, theme = 'light') => graph.tokens.find(t => t.name === n && t.theme === theme)!.level;
    expect(level('--neutral-200')).toBe(0);
    expect(level('--tokenator-primitive-neutral-200')).toBe(1);
    expect(level('--tokenator-semantic-surface-canvas')).toBe(2);
    // A dark override resolves against the base theme's tokens, so it is not taken for a primitive.
    expect(level('--tokenator-semantic-surface-canvas', 'dark')).toBe(2);
  });

  it('maps values: colours to hex, floats by name group, strings, timing and easing', async () => {
    const { graph } = await fromFixture();
    const raw = (n: string, theme = 'light') => graph.tokens.find(t => t.name === n && t.theme === theme)!;
    expect(raw('--blue-500').rawValue).toBe('#006eff');
    expect(raw('--tokenator-primitive-neutral-0').rawValue).toBe('#ffffff');
    expect(raw('--tokenator-primitive-neutral-0', 'dark').rawValue).toBe('#000000');
    expect(raw('--tokenator-primitive-brand-50', 'dark').rawValue).toBe('#00080d');
    expect(raw('--spacing-8').rawValue).toBe('8px');
    expect(raw('--sizes-body-1').rawValue).toBe('16px');
    expect(raw('--fonts-regular-weight').rawValue).toBe('500');
    expect(raw('--fonts-heading-family')).toMatchObject({ rawValue: 'Geist', dtcgType: 'fontFamily' });
    expect(raw('--Timing')).toMatchObject({ rawValue: '0', editable: false });
    expect(raw('--Easing')).toMatchObject({ rawValue: 'cubic-bezier(0.5, 0, 0.5, 1)', dtcgType: 'cubicBezier', editable: false });
  });

  it('gives an alias the type of what it ends at', async () => {
    const { graph } = await fromFixture();
    const t = graph.tokens.find(x => x.name === '--tokenator-semantic-surface-canvas' && x.theme === 'light')!;
    expect(t).toMatchObject({ type: 'color', dtcgType: 'color' });
  });

  it('makes a collection stand for a file, and records where each token sits in it', async () => {
    const { graph, index } = await fromFixture();
    expect(graph.files).toEqual(['Tiers', 'Global', 'Microcopies', 'Spacing', 'Typography-Tokens']);
    expect(graph.fileOrder).toEqual(graph.files);
    expect(index.collectionIdByFile.Tiers).toBe(ID.tiers);
    const first = graph.tokens.find(t => t.name === '--tokenator-semantic-surface-action-primary')!;
    expect(first).toMatchObject({ file: 'Tiers', fileIndex: 0, declIndex: 0 });
    expect(graph.tokens.find(t => t.name === '--blue-500')).toMatchObject({ file: 'Global', fileIndex: 1 });
  });

  it('finds sets from slash groups, one card per theme', async () => {
    const { graph } = await fromFixture();
    const ids = graph.collections.map(c => c.id);
    expect(ids).toContain('--blue');
    expect(ids).toContain('--tokenator-primitive-brand');
    expect(ids).toContain('--tokenator-primitive-brand@dark');
    expect(graph.collections.find(c => c.id === '--tokenator-primitive-brand@dark')).toMatchObject({ theme: 'dark', scopeLabel: 'dark' });
  });

  it('remembers which mode each theme is, per collection, for write-back', async () => {
    const { index } = await fromFixture();
    expect(index.modeIdByTheme[ID.tiers]).toEqual({ light: ID.light, dark: ID.dark });
    expect(index.modeIdByTheme[ID.global]).toEqual({ light: '60:0' });
  });

  it('has nothing to report for a clean file', async () => {
    expect((await fromFixture()).graph.diagnostics).toEqual([]);
  });

  it('is deterministic and JSON-safe', async () => {
    const a = await fromFixture(), b = await fromFixture();
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('can start on another theme', async () => {
    const f = new FakeFigma(); loadVarcanvasSubset(f);
    const snap = await readSnapshot(f.variables);
    expect(snapshotToGraph(snap, { activeTheme: 'dark' }).graph.activeTheme).toBe('dark');
    expect(snapshotToGraph(snap, { activeTheme: 'nope' }).graph.activeTheme).toBe('light');
  });
});

// ── Cases the real subset has no room for ────────────────────────────────────

const variable = (over: Partial<SnapVariable> & Pick<SnapVariable, 'id' | 'name' | 'valuesByMode'>): SnapVariable => ({
  collectionId: 'c1', resolvedType: 'COLOR', scopes: ['ALL_SCOPES'], codeSyntax: {}, description: '',
  remote: false, hiddenFromPublishing: false, ...over,
});
const collection = (id: string, name: string, modes: string[], variableIds: string[]) => ({
  id, name, modes: modes.map((m, i) => ({ modeId: `${id}:${i}`, name: m })), defaultModeId: `${id}:0`,
  variableIds, remote: false, hiddenFromPublishing: false,
});
const RED = { r: 1, g: 0, b: 0, a: 1 };

describe('snapshotToGraph — edge cases', () => {
  it('draws a file of single-mode collections as unthemed, with no theme anywhere', () => {
    const snap: VariableSnapshot = {
      collections: [collection('c1', 'Colours', ['Mode 1'], ['a', 'b'])],
      variables: [
        variable({ id: 'a', name: 'red', valuesByMode: { 'c1:0': RED } }),
        variable({ id: 'b', name: 'accent', valuesByMode: { 'c1:0': { type: 'VARIABLE_ALIAS', id: 'a' } } }),
      ],
    };
    const { graph } = snapshotToGraph(snap);
    expect(graph.themes).toBeUndefined();
    expect(graph.activeTheme).toBeUndefined();
    expect(graph.tokens.every(t => t.theme === undefined)).toBe(true);
    expect(graph.collections.every(c => c.theme === undefined)).toBe(true);
    expect(graph.tokens.find(t => t.name === '--accent')?.level).toBe(1);
  });

  it('shows an alias to a variable that is not in the file, with a note, and does not break', () => {
    const snap: VariableSnapshot = {
      collections: [collection('c1', 'C', ['Mode 1'], ['a'])],
      variables: [variable({ id: 'a', name: 'lib', valuesByMode: { 'c1:0': { type: 'VARIABLE_ALIAS', id: 'VariableID:lib:1' } } })],
    };
    const { graph } = snapshotToGraph(snap);
    expect(graph.tokens[0].refs).toHaveLength(1);
    expect(graph.tokens[0].level).toBe(1);
    expect(graph.diagnostics?.[0]).toMatch(/not in this file/);
  });

  it('shows a variable it cannot read as read-only, with a note', () => {
    const snap: VariableSnapshot = {
      collections: [collection('c1', 'C', ['Mode 1'], ['a'])],
      variables: [variable({ id: 'a', name: 'odd', resolvedType: 'HOLOGRAM', valuesByMode: { 'c1:0': { weird: true } } })],
    };
    const { graph } = snapshotToGraph(snap);
    expect(graph.tokens[0]).toMatchObject({ editable: false });
    expect(graph.diagnostics?.[0]).toMatch(/cannot read/);
  });

  it('marks a remote (library) variable read-only', () => {
    const snap: VariableSnapshot = {
      collections: [collection('c1', 'C', ['Mode 1'], ['a'])],
      variables: [variable({ id: 'a', name: 'lib', remote: true, valuesByMode: { 'c1:0': RED } })],
    };
    expect(snapshotToGraph(snap).graph.tokens[0].editable).toBe(false);
  });

  it('needs no note for a CSS name that had to change, since people are shown the path', () => {
    const snap: VariableSnapshot = {
      collections: [collection('c1', 'A', ['Mode 1'], ['a']), collection('c2', 'B', ['Mode 1'], ['b'])],
      variables: [
        variable({ id: 'a', name: 'Timing', valuesByMode: { 'c1:0': RED } }),
        variable({ id: 'b', name: 'Timing', collectionId: 'c2', valuesByMode: { 'c2:0': RED } }),
      ],
    };
    const { graph, index } = snapshotToGraph(snap);
    expect(index.nameById).toEqual({ a: '--Timing', b: '--Timing--b' });
    expect(graph.diagnostics).toEqual([]);
    // What a person reads is collection/group/variable, which does not clash.
    expect(graph.tokens.map(t => [t.file, ...(t.jsonPath ?? [])].join('/'))).toEqual(['A/Timing', 'B/Timing']);
  });

  it('puts a collection\'s default mode in the base whatever it is called, and its other modes in their own themes', () => {
    const snap: VariableSnapshot = {
      collections: [
        collection('c1', 'Tiers', ['light', 'dark'], ['a']),
        collection('c2', 'Layout', ['Desktop', 'Mobile'], ['b']),
      ],
      variables: [
        variable({ id: 'a', name: 'bg', valuesByMode: { 'c1:0': RED, 'c1:1': RED } }),
        variable({ id: 'b', name: 'gap', collectionId: 'c2', resolvedType: 'FLOAT', valuesByMode: { 'c2:0': 16, 'c2:1': 8 } }),
      ],
    };
    const { graph, index } = snapshotToGraph(snap);
    expect(graph.themes).toEqual(['light', 'dark', 'Mobile']);
    expect(graph.tokens.filter(t => t.name === '--gap').map(t => [t.theme, t.rawValue])).toEqual([['light', '16px'], ['Mobile', '8px']]);
    expect(index.modeIdByTheme.c2).toEqual({ light: 'c2:0', Mobile: 'c2:1' });
  });

  it('skips a mode named like the base theme, with a note', () => {
    const snap: VariableSnapshot = {
      collections: [collection('c1', 'A', ['light', 'dark'], []), collection('c2', 'B', ['dark', 'light'], ['b'])],
      variables: [variable({ id: 'b', name: 'x', collectionId: 'c2', valuesByMode: { 'c2:0': RED, 'c2:1': RED } })],
    };
    const { graph } = snapshotToGraph(snap);
    expect(graph.diagnostics?.[0]).toMatch(/name of the base theme/);
    expect(graph.tokens.filter(t => t.name === '--x')).toHaveLength(1);
  });

  it('keeps a variable the collection did not list, and reports one that belongs to no collection', () => {
    const snap: VariableSnapshot = {
      collections: [collection('c1', 'C', ['Mode 1'], [])],
      variables: [
        variable({ id: 'a', name: 'unlisted', valuesByMode: { 'c1:0': RED } }),
        variable({ id: 'z', name: 'lost', collectionId: 'nope', valuesByMode: { 'x:0': RED } }),
      ],
    };
    const { graph } = snapshotToGraph(snap);
    expect(graph.tokens.map(t => t.name)).toEqual(['--unlisted']);
    expect(graph.diagnostics).toEqual(['1 variable belongs to no known collection and is not shown.']);
  });

  it('draws an empty file as an empty graph', () => {
    const { graph } = snapshotToGraph({ collections: [], variables: [] });
    expect(graph).toMatchObject({ tokens: [], collections: [], files: [], diagnostics: [] });
  });
});

describe('snapshotToGraph — the types a category filter reads', () => {
  const ONE = [{ modeId: 'm', name: 'Mode 1' }];
  const snap = (rows: Array<[string, string, SnapVariable['valuesByMode'][string]]>): VariableSnapshot => ({
    collections: [{ id: 'c', name: 'C', modes: ONE, defaultModeId: 'm', variableIds: rows.map(r => r[0]), remote: false, hiddenFromPublishing: false }],
    variables: rows.map(([id, type, value]) => ({
      id, name: id, collectionId: 'c', resolvedType: type, valuesByMode: { m: value },
      scopes: ['ALL_SCOPES'], codeSyntax: {}, description: '', remote: false, hiddenFromPublishing: false,
    })),
  });

  it('gives every type of variable a type of its own', () => {
    const { graph } = snapshotToGraph(snap([
      ['color', 'COLOR', { r: 1, g: 0, b: 0, a: 1 }], ['num', 'FLOAT', 4], ['str', 'STRING', 'x'],
      ['flag', 'BOOLEAN', true], ['dur', 'TIMING', 0.3], ['ease', 'EASING', { type: 'EASE_OUT' }],
    ]));
    expect(Object.fromEntries(graph.tokens.map(t => [t.name, t.dtcgType]))).toEqual({
      '--color': 'color', '--num': 'number', '--str': 'string', '--flag': 'boolean', '--dur': 'duration', '--ease': 'cubicBezier',
    });
  });

  it('gives a boolean, a duration and an easing no swatch, whatever their names sound like', () => {
    const { graph } = snapshotToGraph(snap([['bg-on', 'BOOLEAN', true], ['bg-time', 'TIMING', 1], ['bg-ease', 'EASING', { type: 'LINEAR' }]]));
    for (const t of graph.tokens) { expect(t.type).toBeUndefined(); }
  });
});
