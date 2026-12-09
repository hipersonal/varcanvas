import { describe, it, expect } from 'vitest';
import {
  applyLevels, canApply, displayedLevels, planLevels, remapColumns,
} from './columnOps';
import type { CollectionEntry, TokenEntry } from '../types';

const tok = (name: string, level: number): TokenEntry =>
  ({ name, level, rawValue: '', refs: [], file: 'a.css' });

// Columns 0..3: a0 | b1 c1 | d2 | e3
const levels = new Map([['a0', 0], ['b1', 1], ['c1', 1], ['d2', 2], ['e3', 3]]);
const plan = (action: Parameters<typeof planLevels>[1], level: number) =>
  Object.fromEntries(planLevels(levels, action, level));

describe('canApply', () => {
  it('offers left only past the first column and right only before the last', () => {
    expect(canApply('moveLeft', 0, 2)).toBe(false);
    expect(canApply('mergeLeft', 1, 2)).toBe(true);
    expect(canApply('moveRight', 2, 2)).toBe(false);
    expect(canApply('mergeRight', 1, 2)).toBe(true);
  });

  it('always offers insert, even at either edge', () => {
    expect(canApply('insertLeft', 0, 2)).toBe(true);
    expect(canApply('insertRight', 2, 2)).toBe(true);
  });
});

describe('displayedLevels', () => {
  it('puts a collection member in its card\'s column', () => {
    const member = tok('m', 0);
    const coll = { id: 'x', prefix: 'x', label: 'x', tokens: [member], type: 'color', level: 1, file: 'a.css' } as CollectionEntry;
    expect(displayedLevels([member, tok('t', 2)], [coll])).toEqual(new Map([['m', 1], ['t', 2]]));
  });
});

describe('planLevels', () => {
  it('move left swaps the column with its left neighbour', () => {
    expect(plan('moveLeft', 2)).toEqual({ b1: 2, c1: 2, d2: 1 });
  });

  it('move right swaps the column with its right neighbour', () => {
    expect(plan('moveRight', 0)).toEqual({ a0: 1, b1: 0, c1: 0 });
  });

  it('merge left sends the column into its left neighbour and closes the gap', () => {
    expect(plan('mergeLeft', 1)).toEqual({ b1: 0, c1: 0, d2: 1, e3: 2 });
  });

  it('merge right sends the column into its right neighbour and closes the gap', () => {
    // b1/c1 join d2's column, which shifts down into column 1 — so b1/c1 don't change.
    expect(plan('mergeRight', 1)).toEqual({ d2: 1, e3: 2 });
  });

  it('leaves out tokens that stay put', () => {
    expect(plan('moveLeft', 3)).not.toHaveProperty('a0');
  });

  it('insert before shifts this column and everything past it, leaving earlier ones put', () => {
    // Insert before column 1 (S): a0 stays, b1/c1/d2/e3 all shift up one.
    expect(plan('insertLeft', 1)).toEqual({ b1: 2, c1: 2, d2: 3, e3: 4 });
  });

  it('insert after shifts only columns past this one', () => {
    // Insert after column 1 (S): a0/b1/c1 stay, d2/e3 shift up one.
    expect(plan('insertRight', 1)).toEqual({ d2: 3, e3: 4 });
  });

  it('insert before column 0 shifts every token — the "before Primitives" case', () => {
    expect(plan('insertLeft', 0)).toEqual({ a0: 1, b1: 2, c1: 2, d2: 3, e3: 4 });
  });

  it('insert after the last column moves nothing — appending past all data', () => {
    expect(plan('insertRight', 3)).toEqual({});
  });

  it('insert before and insert after land on the same gap between neighbours', () => {
    // The gutter between S (1) and C (2) is both "after S" and "before C".
    expect(plan('insertRight', 1)).toEqual(plan('insertLeft', 2));
  });
});

describe('remapColumns', () => {
  const titles = new Map([[0, 'P'], [1, 'S'], [2, 'C'], [3, 'X']]);

  it('carries a column\'s own state with it on a move', () => {
    expect([...remapColumns(titles, 'moveRight', 1)].sort()).toEqual([[0, 'P'], [1, 'C'], [2, 'S'], [3, 'X']]);
  });

  it('drops the merged column and keeps the surviving neighbour\'s state', () => {
    expect([...remapColumns(titles, 'mergeLeft', 1)].sort()).toEqual([[0, 'P'], [1, 'C'], [2, 'X']]);
    expect([...remapColumns(titles, 'mergeRight', 1)].sort()).toEqual([[0, 'P'], [1, 'C'], [2, 'X']]);
  });

  it('combines both columns\' state when asked, landing where the neighbour ends up', () => {
    const order = new Map([[0, ['a']], [1, ['b', 'c']], [2, ['d']]]);
    const cat = (t?: string[], s?: string[]) => [...(t ?? []), ...(s ?? [])];
    expect(remapColumns(order, 'mergeLeft', 1, cat).get(0)).toEqual(['a', 'b', 'c']);
    expect(remapColumns(order, 'mergeRight', 1, cat).get(1)).toEqual(['d', 'b', 'c']);
  });

  it('carries every column\'s state past the gap an insert opens, leaving the new column\'s slot empty', () => {
    // Insert after S (1): P keeps 0, S keeps 1, the new column takes 2, C/X shift to 3/4.
    expect([...remapColumns(titles, 'insertRight', 1)].sort()).toEqual([[0, 'P'], [1, 'S'], [3, 'C'], [4, 'X']]);
  });

  it('an insert before column 0 pushes every stored title down, freeing slot 0 for the new column', () => {
    expect([...remapColumns(titles, 'insertLeft', 0)].sort()).toEqual([[1, 'P'], [2, 'S'], [3, 'C'], [4, 'X']]);
  });
});

describe('applyLevels', () => {
  it('moves tokens, their cards and records the overrides', () => {
    const member = tok('m', 0);
    const graph = {
      tokens: [tok('t', 0), member],
      collections: [{ id: 'x', prefix: 'x', label: 'x', tokens: [member], type: 'color', level: 0, file: 'a.css' } as CollectionEntry],
      tierOverrides: {},
    };
    const next = applyLevels(graph, [{ tokenName: 't', newLevel: 2 }, { tokenName: 'm', newLevel: 1 }]);
    expect(next.tokens.map(t => t.level)).toEqual([2, 1]);
    expect(next.collections[0].level).toBe(1);
    expect(next.tierOverrides).toEqual({ t: 2, m: 1 });
  });
});
