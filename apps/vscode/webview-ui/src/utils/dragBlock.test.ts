import { describe, it, expect } from 'vitest';
import { blockTop, orderBlock, splitBlock, stackTops } from './dragBlock';
import { reorderBlockWithHidden } from './ghosts';

const orders = new Map<number, string[]>([
  [0, ['p1', 'p2', 'p3', 'p4']],
  [1, ['s1', 's2', 's3']],
]);
const m = (id: string, level: number) => ({ id, level });
const height = (id: string) => (id.startsWith('c') ? 100 : 50);

describe('orderBlock (VAR-193)', () => {
  it('orders the dragged cards by column, then by position, whatever order React Flow lists them', () => {
    const out = orderBlock([m('s2', 1), m('p3', 0), m('p1', 0)], orders);
    expect(out.map(x => x.id)).toEqual(['p1', 'p3', 's2']);
  });

  it('leaves out anything that is not in a column and any repeat', () => {
    const out = orderBlock([m('__col-0', 0), m('p2', 0), m('p2', 0), m('gone', 0)], orders);
    expect(out.map(x => x.id)).toEqual(['p2']);
  });
});

describe('splitBlock', () => {
  const ordered = [m('p1', 0), m('p3', 0), m('s2', 1)];

  it('takes the whole selection on a sideways drop', () => {
    const { block, untouched } = splitBlock(ordered, 0, true);
    expect(block.map(x => x.id)).toEqual(['p1', 'p3', 's2']);
    expect(untouched).toEqual([]);
  });

  it('reorders only the dragged column on a vertical drop, leaving the rest alone', () => {
    const { block, untouched } = splitBlock(ordered, 0, false);
    expect(block.map(x => x.id)).toEqual(['p1', 'p3']);
    expect(untouched.map(x => x.id)).toEqual(['s2']);
  });
});

describe('stackTops / blockTop', () => {
  it('stacks the block contiguously from the top', () => {
    expect([...stackTops(['a', 'c1', 'b'], height)]).toEqual([['a', 0], ['c1', 50], ['b', 150]]);
  });

  it('finds the block top from the card being held, using the heights of the cards above it', () => {
    // Held card is the third of the block, 150px below the block's top.
    expect(blockTop(400, 'b', ['a', 'c1', 'b'], height)).toBe(250);
  });

  it('never goes above the column', () => {
    expect(blockTop(20, 'b', ['a', 'c1', 'b'], height)).toBe(0);
  });

  it('is just the held card for a single drag', () => {
    expect(blockTop(120, 'x', ['x'], height)).toBe(120);
  });
});

describe('reorderBlockWithHidden', () => {
  it('drops the block contiguously, keeping its internal order', () => {
    // Without b and d the column is a, c, e; slot 2 is above e.
    const out = reorderBlockWithHidden(['a', 'b', 'c', 'd', 'e'], null, ['b', 'd'], 2);
    expect(out).toEqual(['a', 'c', 'b', 'd', 'e']);
  });

  it('gathers a scattered selection at the slot', () => {
    expect(reorderBlockWithHidden(['a', 'b', 'c', 'd'], null, ['a', 'c'], 0)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('puts the block above the card at the slot', () => {
    expect(reorderBlockWithHidden(['a', 'b', 'c', 'd'], null, ['c', 'd'], 0)).toEqual(['c', 'd', 'a', 'b']);
  });

  it('puts it at the end past the last visible card', () => {
    expect(reorderBlockWithHidden(['a', 'b', 'c', 'd'], null, ['a', 'b'], 9)).toEqual(['c', 'd', 'a', 'b']);
  });

  it('keeps hidden cards anchored to the neighbour they follow', () => {
    // [x] is hidden: stored a [x] b c, block {c} dropped above a.
    expect(reorderBlockWithHidden(['a', 'x', 'b', 'c'], new Set(['x']), ['c'], 0)).toEqual(['c', 'a', 'x', 'b']);
  });

  it('keeps the block where its first card was when nothing else is visible', () => {
    expect(reorderBlockWithHidden(['x', 'a', 'y', 'b'], new Set(['x', 'y']), ['a', 'b'], 0))
      .toEqual(['x', 'a', 'b', 'y']);
  });
});
