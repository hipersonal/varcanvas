import { describe, it, expect } from 'vitest';
import {
  FILE_GROUP_COLLAPSED_H, FILE_GROUP_COLLAPSED_SLOT, FILE_GROUP_GAP, FILE_GROUP_HEADER_H, MULTIPLE_FILES,
  findColumnSlot, layoutColumn, neighboursOf, runsOf, type Grouping,
} from './columnRows';

const H = 74;
const slot = () => H;
const files: Record<string, string | undefined> = { a1: 'a.css', a2: 'a.css', b1: 'b.css', b2: 'b.css', b3: 'b.css', s1: MULTIPLE_FILES, x: undefined };
const grouping = (collapsed: string[] = []): Grouping => ({ fileOf: id => files[id], isCollapsed: k => collapsed.includes(k) });

describe('runsOf', () => {
  it('splits an order into consecutive runs by group, a card with none on its own', () => {
    expect(runsOf(['a1', 'a2', 'b1', 'x', 'x', 'a1'], id => files[id]))
      .toEqual([{ key: 'a.css', ids: ['a1', 'a2'] }, { key: 'b.css', ids: ['b1'] }, { key: undefined, ids: ['x'] }, { key: undefined, ids: ['x'] }, { key: 'a.css', ids: ['a1'] }]);
  });
});

describe('layoutColumn', () => {
  it('stacks a plain column from the top', () => {
    const l = layoutColumn(['a1', 'a2', 'b1'], slot);
    expect([...l.y]).toEqual([['a1', 0], ['a2', H], ['b1', 2 * H]]);
    expect(l.groups).toEqual([]);
    expect(l.bottom).toBe(3 * H);
  });

  it('puts a label row above each group and a close below it', () => {
    const l = layoutColumn(['a1', 'a2', 'b1'], slot, grouping());
    expect(l.y.get('a1')).toBe(FILE_GROUP_HEADER_H);
    expect(l.y.get('a2')).toBe(FILE_GROUP_HEADER_H + H);
    const aHeight = FILE_GROUP_HEADER_H + 2 * H + 1;
    expect(l.groups[0]).toMatchObject({ key: 'a.css', top: 0, height: aHeight, collapsed: false });
    const bTop = aHeight + FILE_GROUP_GAP;
    expect(l.groups[1]).toMatchObject({ key: 'b.css', top: bTop });
    expect(l.y.get('b1')).toBe(bTop + FILE_GROUP_HEADER_H);
    expect(l.bottom).toBe(bTop + FILE_GROUP_HEADER_H + H + 1 + FILE_GROUP_GAP);
  });

  it('wraps a column with one file too', () => {
    const l = layoutColumn(['a1'], slot, grouping());
    expect(l.groups).toHaveLength(1);
    expect(l.y.get('a1')).toBe(FILE_GROUP_HEADER_H);
  });

  it('folds a group into one row and moves the groups below it up', () => {
    const open = layoutColumn(['a1', 'a2', 'b1'], slot, grouping());
    const shut = layoutColumn(['a1', 'a2', 'b1'], slot, grouping(['a.css']));
    expect(shut.groups[0]).toMatchObject({ collapsed: true, top: 0, height: FILE_GROUP_COLLAPSED_H });
    expect(shut.groups[1].top).toBe(FILE_GROUP_COLLAPSED_SLOT);
    expect(shut.groups[1].top).toBeLessThan(open.groups[1].top);
    // The folded cards sit where their group does, so edges and focus have somewhere to go.
    expect(shut.y.get('a1')).toBe(0);
    expect(shut.y.get('a2')).toBe(0);
  });

  it('opens and shuts without overlap or gap: each group starts where the last one ended', () => {
    for (const collapsed of [[], ['a.css'], ['b.css'], ['a.css', 'b.css']]) {
      const l = layoutColumn(['a1', 'a2', 'b1', 'b2'], slot, grouping(collapsed));
      expect(l.groups[0].top).toBe(0);
      const aEnd = l.groups[0].top + l.groups[0].height + (l.groups[0].collapsed ? FILE_GROUP_COLLAPSED_SLOT - FILE_GROUP_COLLAPSED_H : FILE_GROUP_GAP);
      expect(l.groups[1].top).toBe(aEnd);
    }
  });

  it('leaves a card with no file out of any group', () => {
    const l = layoutColumn(['a1', 'x', 'b1'], slot, grouping());
    expect(l.groups.map(g => g.key)).toEqual(['a.css', 'b.css']);
    expect(l.y.get('x')).toBe(FILE_GROUP_HEADER_H + H + 1 + FILE_GROUP_GAP);
  });

  it('groups sets that span files under their own key', () => {
    const l = layoutColumn(['a1', 's1'], slot, grouping());
    expect(l.groups.map(g => g.key)).toEqual(['a.css', MULTIPLE_FILES]);
  });
});

describe('findColumnSlot', () => {
  const order = ['a1', 'a2', 'b1', 'b2'];
  const l = layoutColumn(order, slot, grouping());
  const mid = (id: string) => l.y.get(id)! + H / 2;

  it('picks the slot by the middle of each card, in the group it is over', () => {
    expect(findColumnSlot(l.y.get('a1')! + 10, order, slot, grouping())).toEqual({ slot: 0, key: 'a.css' });
    expect(findColumnSlot(mid('a1') + 5, order, slot, grouping())).toEqual({ slot: 1, key: 'a.css' });
    expect(findColumnSlot(mid('b1') + 5, order, slot, grouping())).toEqual({ slot: 3, key: 'b.css' });
  });

  it('decides a drop on a label row by its halves: the end of the group above, or the start of this one', () => {
    const bTop = l.groups[1].top;
    expect(findColumnSlot(bTop + 2, order, slot, grouping())).toEqual({ slot: 2, key: 'a.css' });
    expect(findColumnSlot(bTop + FILE_GROUP_HEADER_H - 2, order, slot, grouping())).toEqual({ slot: 2, key: 'b.css' });
  });

  it('puts a drop above the first label row at the start of the first group, and below the last at the end of the last', () => {
    expect(findColumnSlot(-50, order, slot, grouping())).toEqual({ slot: 0, key: 'a.css' });
    expect(findColumnSlot(l.bottom + 200, order, slot, grouping())).toEqual({ slot: 4, key: 'b.css' });
  });

  it('ends the group above when dropped in the gap after it', () => {
    const gap = l.groups[0].top + l.groups[0].height + 2;
    expect(findColumnSlot(gap, order, slot, grouping())).toEqual({ slot: 2, key: 'a.css' });
  });

  it('puts a drop on a folded group into that group, at its end', () => {
    const g = grouping(['b.css']);
    const folded = layoutColumn(order, slot, g);
    expect(findColumnSlot(folded.groups[1].top + 5, order, slot, g)).toEqual({ slot: 4, key: 'b.css', intoCollapsed: true });
  });

  it('is plain slot-finding in a column without groups', () => {
    expect(findColumnSlot(10, order, slot)).toEqual({ slot: 0 });
    expect(findColumnSlot(H + 10, order, slot)).toEqual({ slot: 1 });
    expect(findColumnSlot(10_000, order, slot)).toEqual({ slot: 4 });
  });

  it('is slot 0 for an empty column', () => {
    expect(findColumnSlot(30, [], slot, grouping())).toEqual({ slot: 0 });
  });
});

describe('neighboursOf', () => {
  const names = (id: string) => (id === 's1' ? ['--s-1', '--s-2'] : [`--${id}`]);
  const order = ['a1', 'a2', 'b1', 'b2'];
  const fileOf = (id: string) => files[id];

  it('gives the token above, and the one below, in the same group', () => {
    expect(neighboursOf(order, 1, 'a.css', fileOf, names)).toEqual({ after: '--a1', before: '--a2' });
    expect(neighboursOf(order, 3, 'b.css', fileOf, names)).toEqual({ after: '--b1', before: '--b2' });
  });

  it('gives only the one inside the group at a group edge', () => {
    expect(neighboursOf(order, 2, 'a.css', fileOf, names)).toEqual({ after: '--a2' });
    expect(neighboursOf(order, 2, 'b.css', fileOf, names)).toEqual({ before: '--b1' });
  });

  it('uses the last member of a set above, and the first of one below', () => {
    expect(neighboursOf(['s1', 'a1'], 1, undefined, fileOf, names)).toEqual({ after: '--s-2', before: '--a1' });
  });

  it('is empty for an empty group', () => {
    expect(neighboursOf([], 0, 'c.css', fileOf, names)).toEqual({});
  });
});
