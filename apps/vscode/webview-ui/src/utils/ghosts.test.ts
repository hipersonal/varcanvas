import { describe, it, expect } from 'vitest';
import { reorderWithHidden, visibleOrder, withGhostsHidden, type Ghosts } from './ghosts';

describe('withGhostsHidden', () => {
  it('promotes every ghost to hidden and leaves none dimmed', () => {
    const out = withGhostsHidden({ ghostIds: new Set(['a', 'b']), hiddenIds: new Set() });
    expect([...out.hiddenIds!].sort()).toEqual(['a', 'b']);
    expect(out.ghostIds!.size).toBe(0);
  });

  it('keeps the nodes that were already hidden', () => {
    const out = withGhostsHidden({ ghostIds: new Set(['a']), hiddenIds: new Set(['x']) });
    expect([...out.hiddenIds!].sort()).toEqual(['a', 'x']);
  });

  it('handles a missing hidden set', () => {
    const out = withGhostsHidden({ ghostIds: new Set(['a']), hiddenIds: null });
    expect([...out.hiddenIds!]).toEqual(['a']);
  });

  it('returns the very same object when there is nothing to promote', () => {
    const none: Ghosts = { ghostIds: null, hiddenIds: null };
    const empty: Ghosts = { ghostIds: new Set(), hiddenIds: new Set(['x']) };
    expect(withGhostsHidden(none)).toBe(none);
    expect(withGhostsHidden(empty)).toBe(empty);
  });

  it('does not mutate its input', () => {
    const input: Ghosts = { ghostIds: new Set(['a']), hiddenIds: new Set(['x']) };
    withGhostsHidden(input);
    expect([...input.ghostIds!]).toEqual(['a']);
    expect([...input.hiddenIds!]).toEqual(['x']);
  });
});

describe('visibleOrder', () => {
  const order = ['a', 'b', 'c', 'd'];

  it('drops the hidden ids so the rest close up', () => {
    expect(visibleOrder(order, new Set(['b', 'c']))).toEqual(['a', 'd']);
  });

  it('keeps the original order of what remains', () => {
    expect(visibleOrder(order, new Set(['a']))).toEqual(['b', 'c', 'd']);
  });

  it('returns the very same array when nothing is hidden', () => {
    expect(visibleOrder(order, null)).toBe(order);
    expect(visibleOrder(order, new Set())).toBe(order);
  });

  it('can empty a column entirely', () => {
    expect(visibleOrder(order, new Set(order))).toEqual([]);
  });

  it('ignores hidden ids that are not in this column', () => {
    expect(visibleOrder(order, new Set(['zz']))).toEqual(order);
  });

  it('does not mutate its input', () => {
    const input = [...order];
    visibleOrder(input, new Set(['a']));
    expect(input).toEqual(order);
  });

  it('pairs with withGhostsHidden: promoted ghosts leave the order', () => {
    const { hiddenIds } = withGhostsHidden({ ghostIds: new Set(['b']), hiddenIds: new Set(['d']) });
    expect(visibleOrder(order, hiddenIds)).toEqual(['a', 'c']);
  });
});

describe('reorderWithHidden — dropping while part of the column is hidden', () => {
  // stored: a [b] c [d] e   — b and d are hidden, so the user sees a, c, e
  const stored = ['a', 'b', 'c', 'd', 'e'];
  const hidden = new Set(['b', 'd']);

  it('drops before the visible node in that slot, leaving hidden anchors put', () => {
    // visible others are a, c; dropping e at slot 1 puts it just before c
    expect(reorderWithHidden(stored, hidden, 'e', 1)).toEqual(['a', 'b', 'e', 'c', 'd']);
  });

  it('drops at the very top', () => {
    expect(reorderWithHidden(stored, hidden, 'e', 0)).toEqual(['e', 'a', 'b', 'c', 'd']);
  });

  it('drops past the last visible card, ahead of trailing hidden nodes', () => {
    // visible others are a, c; slot 2 is past the end, so e follows c but keeps d after it
    expect(reorderWithHidden(stored, hidden, 'e', 2)).toEqual(['a', 'b', 'c', 'e', 'd']);
  });

  it('keeps every id — hiding never drops one', () => {
    for (const slot of [0, 1, 2, 5]) {
      expect([...reorderWithHidden(stored, hidden, 'e', slot)].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    }
  });

  it('matches plain splice behaviour when nothing is hidden', () => {
    const plain = (order: string[], id: string, slot: number) => {
      const others = order.filter(x => x !== id);
      others.splice(slot, 0, id);
      return others;
    };
    for (const slot of [0, 1, 2, 3, 4]) {
      expect(reorderWithHidden(stored, null, 'c', slot)).toEqual(plain(stored, 'c', slot));
    }
  });

  it('leaves the stored order alone when nothing else is visible', () => {
    // No visible anchor means the drop carries no ordering information, so the
    // node must not be shuffled past the hidden ones behind the filter.
    const only = ['a', 'b', 'c'];
    expect(reorderWithHidden(only, new Set(['b', 'c']), 'a', 0)).toBe(only);
    expect(reorderWithHidden(only, new Set(['a', 'b']), 'c', 0)).toBe(only);
  });

  it('does not mutate the stored order', () => {
    const input = [...stored];
    reorderWithHidden(input, hidden, 'e', 1);
    expect(input).toEqual(stored);
  });

  it('round-trips: the filter only reorders what was dragged', () => {
    // b and d stay in the same relative spots they held before the drag
    const after = reorderWithHidden(stored, hidden, 'e', 1);
    expect(after.indexOf('b')).toBeGreaterThan(after.indexOf('a'));
    expect(after.indexOf('d')).toBeGreaterThan(after.indexOf('c'));
  });
});
