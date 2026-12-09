import { describe, expect, it, vi } from 'vitest';
import type { Edit } from '../src/shared/protocol';
import type { TokenGraph } from '@varcanvas/ui/types';
import type { SnapVariable, VariableSnapshot } from '../src/shared/variableSnapshot';
import { snapshotToGraph } from '../src/shared/variablesToGraph';
import { searchTerms } from '@varcanvas/ui/utils/tokenSearch';
import { graphToCanvas } from '../src/ui/graphToCanvas';
import type { AddData } from '../src/ui/columnNodes';
import { COLUMN_COLLAPSED_W } from '@varcanvas/ui/utils/columnLayout';
import { syntheticSnapshot } from './support/syntheticFile';

const color = (r: number, g: number, b: number) => ({ r, g, b, a: 1 });
const alias = (id: string) => ({ type: 'VARIABLE_ALIAS' as const, id });
const variable = (over: Pick<SnapVariable, 'id' | 'name' | 'valuesByMode' | 'collectionId'>): SnapVariable => ({
  resolvedType: 'COLOR', scopes: ['ALL_SCOPES'], codeSyntax: {}, description: '', remote: false, hiddenFromPublishing: false, ...over,
});

// A primitive in a one-mode collection, and two semantics in a light/dark one: `surface` differs by mode, `text` does not.
const snapshot: VariableSnapshot = {
  collections: [
    { id: 'C:g', name: 'Global', modes: [{ modeId: 'g0', name: 'Mode 1' }], defaultModeId: 'g0', variableIds: ['V:white', 'V:ink'], remote: false, hiddenFromPublishing: false },
    { id: 'C:t', name: 'Tiers', modes: [{ modeId: 'l', name: 'light' }, { modeId: 'd', name: 'dark' }], defaultModeId: 'l', variableIds: ['V:surface', 'V:text'], remote: false, hiddenFromPublishing: false },
  ],
  variables: [
    variable({ id: 'V:white', name: 'white', collectionId: 'C:g', valuesByMode: { g0: color(1, 1, 1) } }),
    variable({ id: 'V:ink', name: 'ink', collectionId: 'C:g', valuesByMode: { g0: color(0.1, 0.1, 0.1) } }),
    variable({ id: 'V:surface', name: 'surface', collectionId: 'C:t', valuesByMode: { l: alias('V:white'), d: alias('V:ink') } }),
    variable({ id: 'V:text', name: 'text', collectionId: 'C:t', valuesByMode: { l: alias('V:ink'), d: alias('V:ink') } }),
  ],
};

const none = { expanded: new Set<string>(), onToggle: () => {} };
const canvas = (graph: TokenGraph = snapshotToGraph(snapshot).graph as unknown as TokenGraph) => graphToCanvas(graph, none);
const node = (c: ReturnType<typeof canvas>, id: string) => c.nodes.find(n => n.id === id);
/** The cards, without the headers and buttons that make up a column around them (VAR-218). */
const cards = (c: ReturnType<typeof canvas>) => c.nodes.filter(n => n.type === 'tokenNode' || n.type === 'collectionNode');

describe('graphToCanvas', () => {
  it('draws a card for each variable, in the column of the collection it is in', () => {
    const c = canvas();
    const level = (id: string) => (node(c, id)!.data as { level: number }).level;
    expect(level('--white')).toBe(0);
    expect(level('--surface')).toBe(1);
    expect(node(c, '--surface')!.position.x).toBeGreaterThan(node(c, '--white')!.position.x);
  });

  it('stacks the cards of a column without overlap', () => {
    const c = canvas();
    const ys = c.nodes.filter(n => (n.data as { level: number }).level === 0).map(n => n.position.y).sort((a, b) => a - b);
    expect(new Set(ys).size).toBe(ys.length);
  });

  it('draws a line for each alias', () => {
    const c = canvas();
    const links = c.edges.map(e => `${e.source}>${e.target}`);
    expect(links).toContain('--white>--surface');
    expect(links).toContain('--ink>--text');
  });

  it('puts the other mode of a variable that differs under its card, marked with a chip', () => {
    const c = canvas();
    const light = node(c, '--surface')!;
    const dark = node(c, '--surface@dark|')!;
    expect(dark.position.y).toBeGreaterThan(light.position.y);
    expect((light.data as { variantChips?: string[] }).variantChips).toEqual(['Light']);
    expect((dark.data as { variantChips?: string[] }).variantChips).toEqual(['Dark']);
    expect(c.edges.some(e => e.source === '--ink' && e.target === '--surface@dark|')).toBe(true);
  });

  it('draws one card for a variable that is the same in every mode, with no chip', () => {
    const c = canvas();
    expect(node(c, '--text@dark|')).toBeUndefined();
    expect((node(c, '--text')!.data as { variantChips?: string[] }).variantChips).toBeUndefined();
  });

  it('shows no chips, and no second card, in a file with one mode', () => {
    const one: VariableSnapshot = { collections: [snapshot.collections[0]], variables: snapshot.variables.slice(0, 2) };
    const c = canvas(snapshotToGraph(one).graph as unknown as TokenGraph);
    expect(cards(c).map(n => n.id).sort()).toEqual(['--ink', '--white']);
    expect(c.nodes.every(n => (n.data as { variantChips?: string[] }).variantChips === undefined)).toBe(true);
  });

  it('is read-only until write-back exists: cards cannot be dragged or edited', () => {
    const c = canvas();
    expect(c.nodes.every(n => n.draggable === false)).toBe(true);
    expect(c.nodes.filter(n => n.type === 'tokenNode').every(n => (n.data as { editingLocked?: boolean }).editingLocked)).toBe(true);
  });

  it('draws an empty file as an empty canvas', () => {
    const c = canvas(snapshotToGraph({ collections: [], variables: [] }).graph as unknown as TokenGraph);
    expect(c.nodes).toEqual([]);
    expect(c.edges).toEqual([]);
  });

  it('resolves a colour through its alias for the swatch', () => {
    const c = canvas();
    expect((node(c, '--surface')!.data as { sampleColor?: string }).sampleColor).toMatch(/^#?f{3,}|rgb/i);
  });
});


describe('graphToCanvas — a link is shown as a link', () => {
  // `brand` links to `blue` in the same collection, so both stand in column 0.
  const sameColumn: VariableSnapshot = {
    collections: [{ id: 'C:g', name: 'Global', modes: [{ modeId: 'g0', name: 'Mode 1' }], defaultModeId: 'g0', variableIds: ['V:blue', 'V:brand'], remote: false, hiddenFromPublishing: false }],
    variables: [
      variable({ id: 'V:blue', name: 'blue', collectionId: 'C:g', valuesByMode: { g0: color(0, 0, 1) } }),
      variable({ id: 'V:brand', name: 'brand', collectionId: 'C:g', valuesByMode: { g0: alias('V:blue') } }),
    ],
  };
  const dataOf = (c: ReturnType<typeof canvas>, id: string) => node(c, id)!.data as { level: number; refs: string[]; rawValue: string };

  it('keeps the depth of a link in its own card, whatever column it is in, so it reads "→ blue" and not var(--blue)', () => {
    const c = canvas(snapshotToGraph(sameColumn).graph as unknown as TokenGraph);
    expect(node(c, '--brand')!.position.x).toBe(node(c, '--blue')!.position.x);
    expect(dataOf(c, '--blue').level).toBe(0);
    expect(dataOf(c, '--brand').level).toBeGreaterThan(0);
    expect(dataOf(c, '--brand').refs).toEqual(['--blue']);
  });
});

describe('graphToCanvas — a variable is named collection/group/variable', () => {
  const grouped: VariableSnapshot = {
    collections: [
      { id: 'C:g', name: 'Global', modes: [{ modeId: 'g0', name: 'Mode 1' }], defaultModeId: 'g0', variableIds: ['V:blue', 'V:s1', 'V:s2', 'V:s3'], remote: false, hiddenFromPublishing: false },
      { id: 'C:b', name: 'Brand', modes: [{ modeId: 'b0', name: 'Mode 1' }], defaultModeId: 'b0', variableIds: ['V:accent'], remote: false, hiddenFromPublishing: false },
    ],
    variables: [
      variable({ id: 'V:blue', name: 'colors/blue/500', collectionId: 'C:g', valuesByMode: { g0: color(0, 0, 1) } }),
      variable({ id: 'V:s1', name: 'red/100', collectionId: 'C:g', valuesByMode: { g0: color(1, 0, 0) } }),
      variable({ id: 'V:s2', name: 'red/200', collectionId: 'C:g', valuesByMode: { g0: color(1, 0.3, 0) } }),
      variable({ id: 'V:s3', name: 'red/300', collectionId: 'C:g', valuesByMode: { g0: alias('V:s1') } }),
      variable({ id: 'V:accent', name: 'accent', collectionId: 'C:b', valuesByMode: { b0: alias('V:blue') } }),
    ],
  };
  const grouped$ = () => graphToCanvas(snapshotToGraph(grouped).graph as unknown as TokenGraph, none);
  const dataOf = (c: ReturnType<typeof canvas>, id: string) => node(c, id)!.data as { displayName: string; displayRef?: string };

  it('puts the collection, the groups and the variable on a card, and on the card it links to', () => {
    const c = grouped$();
    expect(dataOf(c, '--colors-blue-500').displayName).toBe('Global/colors/blue/500');
    expect(dataOf(c, '--accent').displayName).toBe('Brand/accent');
    expect(dataOf(c, '--accent').displayRef).toBe('Global/colors/blue/500');
  });

  it('gives a set its members\' paths, a link as "→ path", and the path they share as its label', () => {
    const c = grouped$();
    const set = c.nodes.find(n => n.type === 'collectionNode')!.data as { displayLabel: string; displayMembers: Array<{ name: string; value: string }> };
    expect(set.displayMembers).toEqual([
      { name: 'Global/red/100', value: '#ff0000' },
      { name: 'Global/red/200', value: '#ff4d00' },
      { name: 'Global/red/300', value: '→ Global/red/100' },
    ]);
    expect(set.displayLabel).toBe('Global/red');
  });

  it('says the path for a name asked about', () => {
    const c = grouped$();
    expect(c.pathOf('--colors-blue-500')).toBe('Global/colors/blue/500');
    expect(c.pathOf('--gone')).toBe('gone');
  });

  it('finds a variable by its path as well as by its name and value', () => {
    const found = (term: string) => graphToCanvas(snapshotToGraph(grouped).graph as unknown as TokenGraph, { ...none, search: [term] });
    // `brand/accent` is in no CSS name, and only the path has the collection in it.
    expect(cards(found('brand/accent')).map(n => n.id)).toEqual(['--accent']);
    expect(cards(found('global/colors')).map(n => n.id)).toEqual(['--colors-blue-500']);
  });
});

describe('graphToCanvas — a collapsed column', () => {
  const onToggleColumn = vi.fn<(c: string) => void>();
  const folded = (...names: string[]) => graphToCanvas(snapshotToGraph(snapshot).graph as unknown as TokenGraph, { ...none, collapsed: new Set(names), onToggleColumn, onNewToken: () => {}, onNewCollection: () => {} });
  const header = (c: ReturnType<typeof canvas>, name: string) => node(c, `column-header:${name}`)!;

  it('draws no cards in it, and so no lines to them, and keeps its header as a strip', () => {
    const c = folded('Global');
    expect(cards(c).map(n => n.id)).not.toContain('--white');
    expect(cards(c).map(n => n.id)).not.toContain('--ink');
    expect(cards(c).map(n => n.id)).toContain('--text');
    expect(c.edges).toEqual([]);
    expect(header(c, 'Global').data).toMatchObject({ collapsed: true, width: COLUMN_COLLAPSED_W });
    expect(header(c, 'Tiers').data).toMatchObject({ collapsed: false, width: 240 });
  });

  it('pulls the columns after it in behind the strip, and the Create Collection column with them', () => {
    const c = folded('Global');
    expect(header(c, 'Tiers').position.x).toBe(COLUMN_COLLAPSED_W + 80);
    expect(node(c, 'new-collection')!.position.x).toBe(COLUMN_COLLAPSED_W + 80 + 320);
    expect(header(canvas(), 'Tiers').position.x).toBe(320);
  });

  it('has no button to add a token to it, and its fold button reports its collection', () => {
    const c = folded('Tiers');
    expect(c.nodes.some(n => n.id.startsWith('new-token:') && n.id.endsWith(':Tiers'))).toBe(false);
    expect(c.nodes.some(n => n.id.startsWith('new-token:') && n.id.endsWith(':Global'))).toBe(true);
    (header(c, 'Tiers').data as { onToggleCollapse: () => void }).onToggleCollapse();
    expect(onToggleColumn).toHaveBeenCalledWith('Tiers');
  });

  it('is still a strip when a search finds nothing in it', () => {
    const c = graphToCanvas(snapshotToGraph(snapshot).graph as unknown as TokenGraph, { ...none, collapsed: new Set(['Global']), search: searchTerms(['surface']) });
    expect(header(c, 'Global')).toBeDefined();
  });

  it('lets a header and the Create buttons take the pointer, which React Flow takes from a node that cannot be selected or dragged', () => {
    const c = folded('Tiers');
    for (const id of ['column-header:Global', 'new-token:top:Global', 'new-collection']) {
      expect(node(c, id)!.style).toMatchObject({ pointerEvents: 'all' });
    }
  });

  it('draws as before when none is collapsed', () => {
    expect(header(folded(), 'Global').data).toMatchObject({ collapsed: false });
  });
});

describe('graphToCanvas — editing (VAR-210)', () => {
  const editable = () => {
    const onEdit = vi.fn<(e: Edit) => void>();
    const c = graphToCanvas(snapshotToGraph(snapshot).graph as unknown as TokenGraph, { ...none, onEdit });
    return { c, onEdit };
  };
  const field = (c: ReturnType<typeof canvas>, id: string) =>
    (node(c, id)!.data as { onFieldChange: (f: 'name' | 'value', v: string) => void }).onFieldChange;

  it('opens cards for editing only when there is somewhere to send the edit', () => {
    const { c } = editable();
    expect(c.nodes.filter(n => n.type === 'tokenNode').every(n => (n.data as { editingLocked: boolean }).editingLocked === false)).toBe(true);
    expect((node(canvas(), '--white')!.data as { editingLocked: boolean }).editingLocked).toBe(true);
  });

  it('sends a value typed on a card, in the mode the card is drawn in', () => {
    const { c, onEdit } = editable();
    field(c, '--surface')('value', '#123456');
    field(c, '--surface@dark|')('value', '#654321');
    expect(onEdit).toHaveBeenNthCalledWith(1, { kind: 'value', name: '--surface', theme: 'light', value: '#123456' });
    expect(onEdit).toHaveBeenNthCalledWith(2, { kind: 'value', name: '--surface', theme: 'dark', value: '#654321' });
  });

  it('sends a rename, and nothing for a value or name left as it was', () => {
    const { c, onEdit } = editable();
    field(c, '--white')('name', '--Global/paper');
    expect(onEdit).toHaveBeenCalledWith({ kind: 'rename', name: '--white', newName: '--Global/paper' });
    onEdit.mockClear();
    field(c, '--white')('name', '--Global/white');   // what the card showed, edited to the same
    field(c, '--white')('value', (node(c, '--white')!.data as { rawValue: string }).rawValue);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('turns a line drawn from one variable to another into a link, on the target\'s mode', () => {
    const { c } = editable();
    expect(c.link({ source: '--white', target: '--text', sourceHandle: 'source', targetHandle: 'target' }))
      .toEqual({ kind: 'value', name: '--text', theme: 'light', value: 'var(--white)' });
    expect(c.link({ source: '--ink', target: '--surface@dark|', sourceHandle: 'source', targetHandle: 'target' }))
      .toEqual({ kind: 'value', name: '--surface', theme: 'dark', value: 'var(--ink)' });
  });

  it('turns no line into a link when an end is not a variable, or it joins a variable to itself', () => {
    const { c } = editable();
    expect(c.link({ source: '--white', target: 'nowhere', sourceHandle: 'source', targetHandle: 'target' })).toBeUndefined();
    expect(c.link({ source: '--white', target: '--white', sourceHandle: 'source', targetHandle: 'target' })).toBeUndefined();
  });

  it('cuts a line by unlinking the variable it ends at', () => {
    const { c, onEdit } = editable();
    const line = c.edges.find(e => e.source === '--white' && e.target === '--surface')!;
    (line.data as { onDelete: (id: string, s: string, t: string) => void }).onDelete(line.id, line.source, line.target);
    expect(onEdit).toHaveBeenCalledWith({ kind: 'unlink', name: '--surface', theme: 'light' });
  });

  it('says which variables link to one, in any mode, so a delete can warn', () => {
    const { c } = editable();
    expect(c.dependents('--ink')).toEqual(['--surface', '--text']);
    expect(c.dependents('--white')).toEqual(['--surface']);
    expect(c.dependents('--surface')).toEqual([]);
  });
});

describe('graphToCanvas — the keyword search', () => {
  // A variable that differs by mode is drawn with a card for its other mode beneath it; that is not a separate variable.
  const ids = (c: ReturnType<typeof canvas>) => cards(c).filter(n => !(n.data as { isVariant?: boolean }).isVariant).map(n => n.id).sort();
  // As the app does: the chips, lower-cased once.
  const search = (...chips: string[]) =>
    graphToCanvas(snapshotToGraph(snapshot).graph as unknown as TokenGraph, { ...none, search: searchTerms(chips) });

  it('draws everything when there are no keywords', () => {
    expect(ids(search())).toEqual(ids(canvas()));
  });

  it('keeps only the cards a keyword matches, by name or by value', () => {
    expect(ids(search('surface'))).toEqual(['--surface']);
    expect(ids(search('var(--ink)'))).toContain('--text');
    expect(ids(search('var(--ink)'))).not.toContain('--white');
  });

  it('combines keywords with OR, ignoring case', () => {
    expect(ids(search('surface', 'WHITE'))).toEqual(['--surface', '--white']);
  });

  it('draws a line only between cards that are both left', () => {
    const all = canvas();
    expect(all.edges.length).toBeGreaterThan(0);
    expect(search('surface').edges).toEqual([]);
    expect(search('surface', 'white').edges.length).toBeGreaterThan(0);
  });

  it('draws nothing for a keyword nothing matches', () => {
    expect(search('no-such-thing').nodes).toEqual([]);
  });

  it('still finds every dependent of a hidden variable, so a delete never misses one', () => {
    // Only `ink` is shown (its own value), but `text` and `surface` link to it and are hidden.
    const c = search('#1a1a1a');
    expect(ids(c)).toEqual(['--ink']);
    expect(c.dependents('--ink')).toEqual(canvas().dependents('--ink'));
    expect(c.dependents('--ink').length).toBeGreaterThan(0);
  });
});

describe('graphToCanvas — the category filter (Figma\'s variable types)', () => {
  // One variable of each type, in one one-mode collection. `bg-on` is a boolean whose name sounds like a colour.
  const ONE = [{ modeId: 'm', name: 'Mode 1' }];
  const typed: VariableSnapshot = {
    collections: [{ id: 'C:t', name: 'Typed', modes: ONE, defaultModeId: 'm', variableIds: ['V:bg', 'V:gap', 'V:label', 'V:bg-on', 'V:speed', 'V:ease'], remote: false, hiddenFromPublishing: false }],
    variables: [
      variable({ id: 'V:bg',    name: 'bg',    collectionId: 'C:t', valuesByMode: { m: color(1, 1, 1) } }),
      { ...variable({ id: 'V:gap',   name: 'gap',   collectionId: 'C:t', valuesByMode: { m: 8 } }), resolvedType: 'FLOAT' },
      { ...variable({ id: 'V:label', name: 'label', collectionId: 'C:t', valuesByMode: { m: 'Save' } }), resolvedType: 'STRING' },
      { ...variable({ id: 'V:bg-on', name: 'bg-on', collectionId: 'C:t', valuesByMode: { m: true } }), resolvedType: 'BOOLEAN' },
      { ...variable({ id: 'V:speed', name: 'speed', collectionId: 'C:t', valuesByMode: { m: 0.2 } }), resolvedType: 'TIMING' },
      { ...variable({ id: 'V:ease',  name: 'ease',  collectionId: 'C:t', valuesByMode: { m: { type: 'EASE_IN' } } }), resolvedType: 'EASING' },
    ],
  };
  const typedGraph = snapshotToGraph(typed).graph as unknown as TokenGraph;
  const drawn = (...picked: string[]) =>
    cards(graphToCanvas(typedGraph, { ...none, categories: new Set(picked as never[]) })).map(n => n.id).sort();

  it('draws everything when no category is picked', () => {
    expect(drawn()).toEqual(['--bg', '--bg-on', '--ease', '--gap', '--label', '--speed']);
  });

  it('keeps one Figma type at a time', () => {
    expect(drawn('color')).toEqual(['--bg']);
    expect(drawn('numerical')).toEqual(['--gap']);
    expect(drawn('string')).toEqual(['--label']);
    expect(drawn('boolean')).toEqual(['--bg-on']);
    expect(drawn('timing')).toEqual(['--speed']);
    expect(drawn('animation')).toEqual(['--ease']);
  });

  it('combines categories with OR', () => {
    expect(drawn('numerical', 'boolean')).toEqual(['--bg-on', '--gap']);
  });

  it('does not take a boolean for a colour because of its name', () => {
    expect(drawn('color')).not.toContain('--bg-on');
  });

  it('narrows further with a search, which has to match as well', () => {
    const both = graphToCanvas(typedGraph, { ...none, categories: new Set(['numerical', 'string'] as never[]), search: searchTerms(['save']) });
    expect(cards(both).map(n => n.id)).toEqual(['--label']);
  });

  it('still finds every dependent of a variable a category hides', () => {
    const c = graphToCanvas(snapshotToGraph(snapshot).graph as unknown as TokenGraph, { ...none, categories: new Set(['boolean'] as never[]) });
    expect(c.nodes).toEqual([]);
    expect(c.dependents('--ink')).toEqual(canvas().dependents('--ink'));
  });
});

describe('graphToCanvas — sizes before the cards are drawn', () => {
  it('gives every card the size it will have, so React Flow can tell which are in view', () => {
    const c = canvas();
    expect(c.nodes.length).toBeGreaterThan(0);
    for (const n of c.nodes) {
      expect(n.initialWidth).toBe(240);
      expect(n.initialHeight).toBeGreaterThan(0);
      // React Flow frames the canvas only once every card has a size, drawn or not.
      expect(n.measured).toEqual({ width: 240, height: n.initialHeight });
    }
  });

  it('makes an open set as tall as its rows, and a card one slot less the gap', () => {
    const graph = snapshotToGraph(syntheticSnapshot(100)).graph as unknown as TokenGraph;
    const shut = canvas(graph).nodes;
    const set = shut.find(n => n.type === 'collectionNode')!;
    const open = graphToCanvas(graph, { ...none, expanded: new Set([set.id]) }).nodes.find(n => n.id === set.id)!;
    expect(open.initialHeight!).toBeGreaterThan(set.initialHeight!);
    expect(shut.find(n => n.type === 'tokenNode')!.initialHeight).toBe(58);
  });
});

describe('graphToCanvas — a column is a collection (VAR-218)', () => {
  const coll = (id: string, name: string, variableIds: string[]) =>
    ({ id, name, modes: [{ modeId: `${id}:m`, name: 'Mode 1' }], defaultModeId: `${id}:m`, variableIds, remote: false, hiddenFromPublishing: false });
  const v = (id: string, name: string, collectionId: string, value: object) =>
    variable({ id, name, collectionId, valuesByMode: { [`${collectionId}:m`]: value as never } });
  const graphOf = (s: VariableSnapshot) => snapshotToGraph(s).graph as unknown as TokenGraph;
  const level = (c: ReturnType<typeof canvas>, id: string) => (node(c, id)!.data as { level: number }).level;
  const ofType = (c: ReturnType<typeof canvas>, type: string) => c.nodes.filter(n => n.type === type);

  it('puts a variable and the variable it links to in one column when they are in one collection', () => {
    const one = graphOf({
      collections: [coll('C:a', 'Brand', ['V:a', 'V:b'])],
      variables: [v('V:a', 'blue', 'C:a', color(0, 0, 1)), v('V:b', 'accent', 'C:a', alias('V:a'))],
    });
    const c = canvas(one);
    // The column is where the card stands; its `level` is how deep a link it is, which the card reads to say "→ blue".
    expect(level(c, '--blue')).toBe(0);
    expect(level(c, '--accent')).toBeGreaterThan(0);
    expect(node(c, '--accent')!.position.x).toBe(node(c, '--blue')!.position.x);
  });

  it('draws a header for every collection, empty ones too, in the order the file lists them', () => {
    const g = graphOf({
      collections: [coll('C:a', 'Primitives', ['V:a']), coll('C:e', 'Empty', []), coll('C:b', 'Semantic', ['V:b'])],
      variables: [v('V:a', 'blue', 'C:a', color(0, 0, 1)), v('V:b', 'accent', 'C:b', alias('V:a'))],
    });
    const headers = ofType(canvas(g), 'columnHeaderNode');
    expect(headers.map(n => (n.data as { label: string }).label)).toEqual(['Primitives', 'Empty', 'Semantic']);
    expect(headers.map(n => n.position.x)).toEqual([0, 320, 640]);
  });

  it('has a single "Create Collection" button, and nothing else, in a file with no collections', () => {
    const onNewCollection = vi.fn();
    const c = graphToCanvas(graphOf({ collections: [], variables: [] }), { ...none, onNewToken: vi.fn(), onNewCollection });
    expect(c.nodes.map(n => n.type)).toEqual(['newCollectionNode']);
    expect(c.nodes[0].position.x).toBe(0);
    (c.nodes[0].data as { onClick: () => void }).onClick();
    expect(onNewCollection).toHaveBeenCalledOnce();
  });

  const click = { clientX: 12, clientY: 34 } as React.MouseEvent;

  it('draws a collection with no variables as a header and one "Create Token" button', () => {
    const onNewToken = vi.fn();
    const g = graphOf({ collections: [coll('C:e', 'Primitives', [])], variables: [] });
    const c = graphToCanvas(g, { ...none, onNewToken, onNewCollection: vi.fn() });
    expect(c.nodes.map(n => n.type).sort()).toEqual(['columnHeaderNode', 'newCollectionNode', 'newTokenNode']);
    (ofType(c, 'newTokenNode')[0].data as AddData).onClick(click);
    expect(onNewToken).toHaveBeenCalledWith('Primitives', { x: 12, y: 34 });     // where, for the menu of what to create
  });

  it('puts a button above and one below the cards of a column, and a dashed column after the last', () => {
    const onNewToken = vi.fn();
    const c = graphToCanvas(graphOf(snapshot), { ...none, onNewToken, onNewCollection: vi.fn() });
    const tops = ofType(c, 'newTokenNode').filter(n => n.id.startsWith('new-token:top:'));
    const bottoms = ofType(c, 'newTokenNode').filter(n => n.id.startsWith('new-token:bottom:'));
    expect(tops).toHaveLength(2);
    expect(bottoms).toHaveLength(2);
    const global = (where: typeof tops) => where.find(n => n.id.endsWith(':Global'))!;
    const firstCard = node(c, '--white')!, header = ofType(c, 'columnHeaderNode').find(n => n.id.endsWith(':Global'))!;
    expect(header.position.y + header.initialHeight!).toBeLessThanOrEqual(global(tops).position.y);
    expect(global(tops).position.y + global(tops).initialHeight!).toBeLessThanOrEqual(firstCard.position.y);
    const lastCard = [node(c, '--white')!, node(c, '--ink')!].sort((a, b) => b.position.y - a.position.y)[0];
    expect(global(bottoms).position.y).toBeGreaterThanOrEqual(lastCard.position.y + lastCard.initialHeight!);
    expect(c.nodes.find(n => n.id === 'new-collection')!.position.x).toBe(2 * 320);
    (global(bottoms).data as AddData).onClick(click);
    expect(onNewToken).toHaveBeenCalledWith('Global', { x: 12, y: 34 });
  });

  it('draws no buttons where nothing can be written, and no column to add', () => {
    const c = canvas();
    expect(ofType(c, 'newTokenNode')).toEqual([]);
    expect(ofType(c, 'newCollectionNode')).toEqual([]);
    expect(ofType(c, 'columnHeaderNode')).toHaveLength(2);
  });

  it('shows only the headers of the columns a search or a category leaves cards in, and no buttons', () => {
    const c = graphToCanvas(graphOf(snapshot), { ...none, search: searchTerms(['surface']), onNewToken: vi.fn(), onNewCollection: vi.fn() });
    expect(c.nodes.map(n => n.type).sort()).toEqual(['columnHeaderNode', 'tokenNode', 'tokenNode']);
    expect((ofType(c, 'columnHeaderNode')[0].data as { label: string }).label).toBe('Tiers');
  });

  it('sorts one column without touching another', () => {
    const g = graphOf({
      collections: [coll('C:a', 'One', ['V:z', 'V:a']), coll('C:b', 'Two', ['V:y', 'V:b'])],
      variables: [v('V:z', 'zed', 'C:a', color(0, 0, 1)), v('V:a', 'ace', 'C:a', color(0, 0, 1)),
        v('V:y', 'why', 'C:b', color(0, 0, 1)), v('V:b', 'bee', 'C:b', color(0, 0, 1))],
    });
    const c = graphToCanvas(g, { ...none, sorts: { One: 'alpha' } });
    expect(node(c, '--ace')!.position.y).toBeLessThan(node(c, '--zed')!.position.y);
    expect(node(c, '--why')!.position.y).toBeLessThan(node(c, '--bee')!.position.y);
  });

  it('gives each header the size it will have, and the sort it was given', () => {
    const c = graphToCanvas(graphOf(snapshot), { ...none, sorts: { Global: 'alpha' }, theme: 'dark' });
    const h = ofType(c, 'columnHeaderNode')[0];
    expect(h.initialHeight).toBe(54);
    expect(h.data).toMatchObject({ label: 'Global', sortMode: 'alpha', theme: 'dark', width: 240 });
  });
});

describe('a Number variable\'s card (mockup: Variables and Collections)', () => {
  const token = (name: string, dtcgType: string, type: 'color' | 'text' | 'spacing') =>
    ({ name, rawValue: '3px', refs: [], file: 'Primitives', level: 0, dtcgType, type });
  it('shows the Number glyph, whatever its name says to the CSS reading', () => {
    const graph = { tokens: [token('--text-size-body', 'dimension', 'text'), token('--blue-seed', 'color', 'color')], files: ['Primitives'], collections: [], tiers: {}, tflowCollections: [] } as unknown as TokenGraph;
    const c = graphToCanvas(graph, none);
    expect(node(c, '--text-size-body')?.data).toMatchObject({ glyph: 'number' });
    expect(node(c, '--blue-seed')?.data).not.toHaveProperty('glyph');
  });
});
