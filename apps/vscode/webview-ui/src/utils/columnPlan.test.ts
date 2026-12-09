import { describe, it, expect } from 'vitest';
import { planColumnAction } from './columnPlan';
import { sortColumns, tierRank, type ColumnRecord } from '../../../src/lib/columns';

const col = (id: string, position: string, kind: ColumnRecord['kind'] = 'tier'): ColumnRecord => ({ id, position, kind, title: id });
const order = (cols: readonly ColumnRecord[]) => sortColumns(cols).map(c => c.id);
let n = 0;
const fresh = () => `new-${++n}`;
const plan = (cols: ColumnRecord[], id: string, action: Parameters<typeof planColumnAction>[2], holds: (level: number) => boolean = () => true) =>
  planColumnAction(cols, id, action, fresh, { holdsTokens: holds });

// Primitives | Mixed | Semantic | Components
const withConv = [col('p', 'A'), col('m', 'B', 'converters'), col('s', 'C'), col('c', 'D')];
const plain    = [col('p', 'A'), col('s', 'B'), col('c', 'C')];

describe('moving', () => {
  it('trades the tokens of two tier columns that swap', () => {
    const out = plan(plain, 's', 'moveLeft')!;
    expect(order(out.columns)).toEqual(['s', 'p', 'c']);
    expect(out.tokenStep).toEqual({ action: 'moveLeft', level: 1 });
  });

  it('moves a tier column past the converter column without touching any token', () => {
    const out = plan(withConv, 's', 'moveLeft')!;
    expect(order(out.columns)).toEqual(['p', 's', 'm', 'c']);
    expect(out.tokenStep).toBeUndefined();
    // Their levels are as they were.
    expect(tierRank(out.columns, 's')).toBe(1);
  });

  it('moves the converter column across tiers, which never changes a level', () => {
    const out = plan(withConv, 'm', 'moveRight')!;
    expect(order(out.columns)).toEqual(['p', 's', 'm', 'c']);
    expect(out.tokenStep).toBeUndefined();
  });

  it('does nothing at either end', () => {
    expect(plan(plain, 'p', 'moveLeft')).toBeUndefined();
    expect(plan(plain, 'c', 'moveRight')).toBeUndefined();
    expect(plan(withConv, 'zz', 'moveRight')).toBeUndefined();
  });

  it('re-files nothing: every column keeps its own record', () => {
    const out = plan(plain, 's', 'moveRight')!;
    expect(out.columns.find(c => c.id === 's')?.title).toBe('s');
    expect(out.columns.find(c => c.id === 'c')?.title).toBe('c');
  });
});

describe('merging', () => {
  it('removes the column and sends its tokens to the neighbouring tier', () => {
    const out = plan(plain, 's', 'mergeLeft')!;
    expect(order(out.columns)).toEqual(['p', 'c']);
    expect(out.tokenStep).toEqual({ action: 'mergeLeft', level: 1 });
  });

  it('skips over the converter column — the target is the next tier', () => {
    const out = plan(withConv, 's', 'mergeLeft')!;
    expect(order(out.columns)).toEqual(['p', 'm', 'c']);
    expect(out.tokenStep).toEqual({ action: 'mergeLeft', level: 1 });
  });

  it('cannot merge the converter column, or past the last tier', () => {
    expect(plan(withConv, 'm', 'mergeLeft')).toBeUndefined();
    expect(plan(withConv, 'm', 'mergeRight')).toBeUndefined();
    expect(plan(withConv, 'p', 'mergeLeft')).toBeUndefined();
    expect(plan(withConv, 'c', 'mergeRight')).toBeUndefined();
  });
});

describe('inserting', () => {
  it('adds a tier before a tier at that tier\'s level', () => {
    const out = plan(plain, 's', 'insertLeft')!;
    expect(order(out.columns)).toEqual(['p', out.created!.id, 's', 'c']);
    expect(out.tokenStep).toEqual({ action: 'insertLeft', level: 1 });
    expect(out.created).toMatchObject({ kind: 'tier', title: 'Level 1' });
  });

  it('adds a tier after a tier one level on', () => {
    const out = plan(plain, 's', 'insertRight')!;
    expect(order(out.columns)).toEqual(['p', 's', out.created!.id, 'c']);
    expect(out.tokenStep).toEqual({ action: 'insertLeft', level: 2 });
  });

  it('adds a tier to the right of the converter column — the point of it being a normal column', () => {
    const out = plan(withConv, 'm', 'insertRight')!;
    expect(order(out.columns)).toEqual(['p', 'm', out.created!.id, 's', 'c']);
    // One tier (Primitives) comes before it, so it is level 1 and Semantic moves to 2.
    expect(out.tokenStep).toEqual({ action: 'insertLeft', level: 1 });
    expect(tierRank(out.columns, out.created!.id)).toBe(1);
    expect(tierRank(out.columns, 's')).toBe(2);
  });

  it('adds a tier to the left of the converter column', () => {
    const out = plan(withConv, 'm', 'insertLeft')!;
    expect(order(out.columns)).toEqual(['p', out.created!.id, 'm', 's', 'c']);
    expect(out.tokenStep).toEqual({ action: 'insertLeft', level: 1 });
  });

  it('can add before the first column and after the last, whatever they are', () => {
    expect(order(plan(plain, 'p', 'insertLeft')!.columns)[0]).not.toBe('p');
    expect(order(plan(withConv, 'c', 'insertRight')!.columns).at(-1)).not.toBe('c');
    const convFirst = [col('m', 'A', 'converters'), col('p', 'B')];
    const out = plan(convFirst, 'm', 'insertLeft')!;
    expect(order(out.columns)[0]).toBe(out.created!.id);
    expect(out.tokenStep).toEqual({ action: 'insertLeft', level: 0 });
  });

  it('gives the new column an id that is not taken', () => {
    const out = plan(plain, 's', 'insertRight')!;
    expect(['p', 's', 'c']).not.toContain(out.created!.id);
  });
});

describe('deleting', () => {
  const holds = (level: number) => level !== 1;   // only the second tier column is empty

  it('removes an empty tier column, and shifts the ones after it in like a merge', () => {
    const out = plan(plain, 's', 'delete', holds)!;
    expect(order(out.columns)).toEqual(['p', 'c']);
    expect(out.tokenStep).toEqual({ action: 'mergeRight', level: 1 });
  });

  it('refuses a column that holds tokens — those have to be merged somewhere', () => {
    expect(plan(plain, 'p', 'delete', holds)).toBeUndefined();
  });

  it('refuses when it cannot tell whether the column is empty', () => {
    expect(planColumnAction(plain, 's', 'delete', fresh)).toBeUndefined();
  });

  it('never leaves the canvas with no tier column', () => {
    expect(plan([col('only', 'A')], 'only', 'delete', () => false)).toBeUndefined();
  });

  it('cannot delete the converter column', () => {
    expect(plan(withConv, 'm', 'delete', () => false)).toBeUndefined();
  });

  it('can delete an empty column that sits next to the converter column', () => {
    const out = plan(withConv, 's', 'delete', () => false)!;
    expect(order(out.columns)).toEqual(['p', 'm', 'c']);
  });
});
