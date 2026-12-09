import { describe, it, expect } from 'vitest';
import {
  CONVERTER_COLUMN_ID, insertColumn, isPosition, moveColumn, newColumnId, normaliseColumns, patchColumn,
  effectiveRole, positionBetween, reconcileColumns, removeColumn, roleOfDepth, roleOfTitle, sortColumns, tierRank, tiersOf,
  type ColumnRecord,
} from '../src/lib/columns';

const col = (id: string, position: string, kind: ColumnRecord['kind'] = 'tier', extra: Partial<ColumnRecord> = {}): ColumnRecord =>
  ({ id, position, kind, ...extra });
const ids = (cols: readonly ColumnRecord[]) => sortColumns(cols).map(c => c.id);

describe('positionBetween', () => {
  it('starts in the middle of nothing', () => {
    expect(positionBetween()).toBe('V');
  });

  it('puts a position before, after and between others', () => {
    expect(positionBetween(undefined, 'V') < 'V').toBe(true);
    expect(positionBetween('V') > 'V').toBe(true);
    const mid = positionBetween('A', 'C');
    expect(mid > 'A' && mid < 'C').toBe(true);
  });

  it('can always go deeper between two neighbours', () => {
    const mid = positionBetween('V', 'W');
    expect(mid > 'V' && mid < 'W').toBe(true);
    const deeper = positionBetween('V', mid);
    expect(deeper > 'V' && deeper < mid).toBe(true);
  });

  it('refuses an empty or reversed range', () => {
    expect(() => positionBetween('B', 'A')).toThrow();
    expect(() => positionBetween('B', 'B')).toThrow();
  });

  it('keeps order and uniqueness through many inserts at the same spot, and at random spots', () => {
    // Repeated insertion at the front, the back, and the middle of a growing list.
    let list: string[] = [positionBetween()];
    for (let i = 0; i < 60; i++) { list = [positionBetween(undefined, list[0]), ...list]; }
    for (let i = 0; i < 60; i++) { list = [...list, positionBetween(list[list.length - 1])]; }
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 200; i++) {
      const at = Math.floor(rnd() * (list.length - 1));
      list.splice(at + 1, 0, positionBetween(list[at], list[at + 1]));
    }
    expect([...list].sort()).toEqual(list);
    expect(new Set(list).size).toBe(list.length);
    expect(list.every(isPosition)).toBe(true);
  });
});

describe('ordering', () => {
  const cols = [col('b', 'W'), col('a', 'V'), col('c', 'X', 'converters')];

  it('sorts by position, whatever order they are stored in', () => {
    expect(ids(cols)).toEqual(['a', 'b', 'c']);
  });

  it('numbers the tier columns, skipping the converter column', () => {
    const list = [col('p', 'A'), col('conv', 'B', 'converters'), col('s', 'C'), col('c', 'D')];
    expect(tiersOf(list).map(c => c.id)).toEqual(['p', 's', 'c']);
    expect(tierRank(list, 's')).toBe(1);
    // For the converter column: how many tiers lie before it.
    expect(tierRank(list, 'conv')).toBe(1);
    expect(tierRank(list, 'nope')).toBe(-1);
  });
});

describe('normaliseColumns', () => {
  it('reads a well-formed record', () => {
    const raw = [{ id: 'x', position: 'V', kind: 'tier', title: 'Mine', width: 300, sortMode: 'alpha', targetPath: '/tokens' }];
    expect(normaliseColumns(raw)).toEqual(raw);
  });

  it('keeps a collapsed column collapsed, and takes nothing but true for it', () => {
    const base = { id: 'x', position: 'V', kind: 'tier' };
    expect(normaliseColumns([{ ...base, collapsed: true }])).toEqual([{ ...base, collapsed: true }]);
    expect(normaliseColumns([{ ...base, collapsed: 'yes' }, { ...base, id: 'y', position: 'W', collapsed: false }]))
      .toEqual([base, { ...base, id: 'y', position: 'W' }]);
  });

  it('is cleared by patching it to undefined', () => {
    const cols = normaliseColumns([{ id: 'x', position: 'V', kind: 'tier', collapsed: true }]);
    expect(patchColumn(cols, 'x', { collapsed: undefined })).toEqual([{ id: 'x', position: 'V', kind: 'tier' }]);
  });

  it('drops anything malformed instead of trusting it', () => {
    const good = { id: 'x', position: 'V', kind: 'tier' };
    const out = normaliseColumns([
      null, 'x', {}, { ...good, id: '' }, { ...good, position: 'A0' }, { ...good, position: '' },
      { ...good, kind: 'nope' }, { ...good, id: 'y', position: 'W', width: 5 }, good,
    ]);
    expect(out.map(c => c.id)).toEqual(['x', 'y']);
    // A width outside the range is dropped, the column is kept.
    expect(out.find(c => c.id === 'y')?.width).toBeUndefined();
  });

  it('drops a duplicate id and a second converter column', () => {
    const out = normaliseColumns([
      { id: 'a', position: 'V', kind: 'tier' }, { id: 'a', position: 'W', kind: 'tier' },
      { id: 'c1', position: 'X', kind: 'converters' }, { id: 'c2', position: 'Y', kind: 'converters' },
    ]);
    expect(out.map(c => c.id)).toEqual(['a', 'c1']);
  });

  it('is empty for anything that is not a list', () => {
    expect(normaliseColumns(undefined)).toEqual([]);
    expect(normaliseColumns({})).toEqual([]);
  });
});

describe('reconcileColumns', () => {
  const titles = ['Primitives', 'Semantic', 'Components'];

  it('makes a fresh canvas its three tiers, with the same ids every time', () => {
    const a = reconcileColumns([], { minTiers: 3, tierTitles: titles });
    const b = reconcileColumns([], { minTiers: 3, tierTitles: titles });
    expect(a).toEqual(b);
    expect(a.map(c => [c.id, c.title])).toEqual([['tier-1', 'Primitives'], ['tier-2', 'Semantic'], ['tier-3', 'Components']]);
    expect(a.every(c => c.kind === 'tier')).toBe(true);
  });

  it('grows to what the data needs, at the end, and never shrinks', () => {
    const three = reconcileColumns([], { minTiers: 3, tierTitles: titles });
    const five = reconcileColumns(three, { minTiers: 5, tierTitles: titles });
    expect(ids(five)).toEqual(['tier-1', 'tier-2', 'tier-3', 'tier-4', 'tier-5']);
    expect(five[3].title).toBe('Level 3');
    expect(reconcileColumns(five, { minTiers: 3, tierTitles: titles })).toHaveLength(5);
  });

  it('leaves a stored column exactly as the user left it', () => {
    const stored = [col('mine', 'V', 'tier', { title: 'Brand', width: 300 }), col('b', 'W'), col('c', 'X')];
    const out = reconcileColumns(stored, { minTiers: 3 });
    expect(out.find(c => c.id === 'mine')).toEqual(stored[0]);
  });

  it('gives a column created to grow a stored list an id that is not taken', () => {
    const out = reconcileColumns([col('tier-2', 'V')], { minTiers: 3 });
    expect(new Set(out.map(c => c.id)).size).toBe(out.length);
  });

  it('creates the converter column before the tier its output is in, and keeps it where it is put afterwards', () => {
    const three = reconcileColumns([], { minTiers: 3, tierTitles: titles });
    const withConv = reconcileColumns(three, { minTiers: 3, converters: { beforeTier: 1, title: 'Mixed' } });
    expect(ids(withConv)).toEqual(['tier-1', CONVERTER_COLUMN_ID, 'tier-2', 'tier-3']);
    expect(withConv.find(c => c.id === CONVERTER_COLUMN_ID)).toMatchObject({ kind: 'converters', title: 'Mixed' });

    // The user moves it to the end; it stays there, not "before tier 1" again.
    const moved = moveColumn(moveColumn(withConv, CONVERTER_COLUMN_ID, 1), CONVERTER_COLUMN_ID, 1);
    expect(ids(reconcileColumns(moved, { minTiers: 3, converters: { beforeTier: 1, title: 'Mixed' } })))
      .toEqual(['tier-1', 'tier-2', 'tier-3', CONVERTER_COLUMN_ID]);
  });

  it('can put the converter column first, or last', () => {
    const three = reconcileColumns([], { minTiers: 3, tierTitles: titles });
    expect(ids(reconcileColumns(three, { minTiers: 3, converters: { beforeTier: 0, title: 'M' } }))[0]).toBe(CONVERTER_COLUMN_ID);
    expect(ids(reconcileColumns(three, { minTiers: 3, converters: { beforeTier: 9, title: 'M' } })).pop()).toBe(CONVERTER_COLUMN_ID);
  });

  it('drops the converter column once there is nothing to put in it', () => {
    const three = reconcileColumns([], { minTiers: 3 });
    const withConv = reconcileColumns(three, { minTiers: 3, converters: { beforeTier: 1, title: 'M' } });
    expect(ids(reconcileColumns(withConv, { minTiers: 3 }))).toEqual(['tier-1', 'tier-2', 'tier-3']);
  });
});

describe('moveColumn', () => {
  const list = [col('a', 'V'), col('b', 'W'), col('c', 'X')];

  it('swaps with the neighbour, and touches no other column', () => {
    const out = moveColumn(list, 'b', -1);
    expect(ids(out)).toEqual(['b', 'a', 'c']);
    expect(out.find(c => c.id === 'c')).toEqual(list[2]);
  });

  it('does nothing at either end or for an unknown column', () => {
    expect(ids(moveColumn(list, 'a', -1))).toEqual(['a', 'b', 'c']);
    expect(ids(moveColumn(list, 'c', 1))).toEqual(['a', 'b', 'c']);
    expect(ids(moveColumn(list, 'zz', 1))).toEqual(['a', 'b', 'c']);
  });

  it('can move past the converter column', () => {
    const l = [col('p', 'A'), col('m', 'B', 'converters'), col('s', 'C')];
    expect(ids(moveColumn(l, 's', -1))).toEqual(['p', 's', 'm']);
  });
});

describe('insertColumn', () => {
  const list = [col('a', 'V'), col('b', 'W')];

  it('adds a column on either side of another without moving any', () => {
    const before = insertColumn(list, 'b', 'before', { id: 'n', kind: 'tier' });
    expect(ids(before)).toEqual(['a', 'n', 'b']);
    expect(before.find(c => c.id === 'a')).toEqual(list[0]);
    expect(before.find(c => c.id === 'b')).toEqual(list[1]);
    expect(ids(insertColumn(list, 'a', 'before', { id: 'n', kind: 'tier' }))).toEqual(['n', 'a', 'b']);
    expect(ids(insertColumn(list, 'b', 'after', { id: 'n', kind: 'tier' }))).toEqual(['a', 'b', 'n']);
  });

  it('can add to the right of the converter column', () => {
    const l = [col('p', 'A'), col('m', 'B', 'converters'), col('s', 'C')];
    expect(ids(insertColumn(l, 'm', 'after', { id: 'n', kind: 'tier' }))).toEqual(['p', 'm', 'n', 's']);
  });

  it('keeps its place however many are added at the same spot', () => {
    let l = list;
    for (let i = 0; i < 40; i++) { l = insertColumn(l, 'a', 'after', { id: `n${i}`, kind: 'tier' }); }
    expect(ids(l)[0]).toBe('a');
    expect(ids(l).at(-1)).toBe('b');
    expect(new Set(l.map(c => c.position)).size).toBe(l.length);
  });
});

describe('removeColumn / patchColumn / newColumnId', () => {
  const list = [col('a', 'V', 'tier', { title: 'A', width: 300 }), col('b', 'W')];

  it('removes one column and leaves the others', () => {
    expect(ids(removeColumn(list, 'a'))).toEqual(['b']);
  });

  it('changes a field, and clears one when it is set to undefined', () => {
    expect(patchColumn(list, 'a', { title: 'New' }).find(c => c.id === 'a')?.title).toBe('New');
    const cleared = patchColumn(list, 'a', { width: undefined }).find(c => c.id === 'a')!;
    expect('width' in cleared).toBe(false);
  });

  it('hands back the same list when nothing changes, or the column is unknown', () => {
    expect(patchColumn(list, 'a', { title: 'A' })).toBe(list);
    expect(patchColumn(list, 'zz', { title: 'x' })).toBe(list);
  });

  it('makes ids that are never taken', () => {
    expect(newColumnId(new Set(), () => 0)).toBe('col-00000');
    const seq = [0, 0.5];
    expect(newColumnId(new Set(['col-00000']), () => seq.shift()!)).not.toBe('col-00000');
  });
});

describe('roles (VAR-167)', () => {
  it('reads the role a title names, in any case', () => {
    for (const t of ['Global', 'globals', 'Primitive', 'PRIMITIVES', 'Base']) { expect(roleOfTitle(t)).toBe('primitive'); }
    for (const t of ['Semantic', 'Semantics', 'Alias', 'Aliases', 'System']) { expect(roleOfTitle(t)).toBe('semantic'); }
    for (const t of ['Component', 'Components']) { expect(roleOfTitle(t)).toBe('component'); }
  });

  it('names no role for anything else, or for a phrase that merely contains a word', () => {
    expect(roleOfTitle('Brand')).toBeUndefined();
    expect(roleOfTitle('Level 3')).toBeUndefined();
    expect(roleOfTitle('Base colours')).toBeUndefined();
    expect(roleOfTitle('')).toBeUndefined();
    expect(roleOfTitle(undefined)).toBeUndefined();
  });

  it('lets what the user mapped a column as win over its title', () => {
    expect(effectiveRole({ kind: 'tier', title: 'Semantic', role: 'primitive' })).toBe('primitive');
    expect(effectiveRole({ kind: 'tier', title: 'Semantic' })).toBe('semantic');
    expect(effectiveRole({ kind: 'tier' })).toBeUndefined();
  });

  it('gives the converter column no role, whatever it is called', () => {
    expect(effectiveRole({ kind: 'converters', title: 'Components', role: 'component' })).toBeUndefined();
  });

  it('puts the first three depths in the first three roles and leaves deeper ones without', () => {
    expect([0, 1, 2, 3].map(roleOfDepth)).toEqual(['primitive', 'semantic', 'component', undefined]);
  });

  it('keeps a role, a workbench order and the workbench sort through the sidecar, and drops bad ones', () => {
    const out = normaliseColumns([
      { id: 'a', position: 'V', kind: 'tier', role: 'semantic', sortMode: 'workbench', workbenchOrder: ['--x', '--y'] },
      { id: 'b', position: 'W', kind: 'tier', role: 'nope', workbenchOrder: ['--x', 3] },
      { id: 'c', position: 'X', kind: 'converters', role: 'primitive' },
    ]);
    expect(out[0]).toMatchObject({ role: 'semantic', sortMode: 'workbench', workbenchOrder: ['--x', '--y'] });
    expect(out[1].role).toBeUndefined();
    expect(out[1].workbenchOrder).toBeUndefined();
    expect(out[2].role).toBeUndefined();
  });
});
