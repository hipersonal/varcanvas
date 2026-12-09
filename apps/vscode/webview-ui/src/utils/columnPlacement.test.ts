import { describe, it, expect } from 'vitest';
import { placeLevels, placedLevel, placementKey, roleRanks } from './columnPlacement';
import type { ColumnRecord } from '../../../src/lib/columns';

const col = (id: string, position: string, title: string, extra: Partial<ColumnRecord> = {}): ColumnRecord =>
  ({ id, position, kind: 'tier', title, ...extra });
const std = [col('p', 'A', 'Primitives'), col('s', 'B', 'Semantic'), col('c', 'C', 'Components')];

const tok = (name: string, level: number) => ({ name, level });
const graphOf = (tokens: Array<{ name: string; level: number }>, tierOverrides: Record<string, number> = {}) =>
  ({ tokens, collections: [] as Array<{ level: number; structLevel?: number; tokens: Array<{ name: string; level: number }> }>, tierOverrides });

describe('roleRanks', () => {
  it('reads roles off the default titles', () => {
    expect([...roleRanks(std)]).toEqual([['primitive', 0], ['semantic', 1], ['component', 2]]);
  });

  it('takes the leftmost column of a role', () => {
    const cols = [col('a', 'A', 'Brand', { role: 'primitive' }), ...std];
    expect(roleRanks(cols).get('primitive')).toBe(0);
    const right = [...std, col('x', 'D', 'More', { role: 'primitive' })];
    expect(roleRanks(right).get('primitive')).toBe(0);
  });

  it('counts the tier columns only, so the converter column does not shift a rank', () => {
    const withConv = [std[0], { id: 'm', position: 'AM', kind: 'converters' as const }, std[1], std[2]];
    expect(roleRanks(withConv).get('semantic')).toBe(1);
  });

  it('lets a mapped role win over the title', () => {
    const cols = [col('a', 'A', 'Semantic', { role: 'component' })];
    expect([...roleRanks(cols)]).toEqual([['component', 0]]);
  });
});

describe('placeLevels', () => {
  it('changes nothing for the standard three columns, and hands back the same graph', () => {
    const g = graphOf([tok('a', 0), tok('b', 1), tok('c', 2)]);
    expect(placeLevels(g, std)).toBe(g);
  });

  it('sends each inferred tier to the first column mapped as it', () => {
    // A new column in front, mapped as primitives, takes over the primitives.
    const cols = [col('n', 'A', 'Brand', { role: 'primitive' }), col('p', 'B', 'Primitives'), col('s', 'C', 'Semantic'), col('c', 'D', 'Components')];
    const out = placeLevels(graphOf([tok('a', 0), tok('b', 1), tok('c', 2)]), cols);
    expect(out.tokens.map(t => t.level)).toEqual([0, 2, 3]);
  });

  it('keeps a pinned token at its pinned level', () => {
    const cols = [col('n', 'A', 'Brand', { role: 'primitive' }), col('p', 'B', 'Primitives'), col('s', 'C', 'Semantic'), col('c', 'D', 'Components')];
    const g = graphOf([tok('pinned', 3), tok('free', 1)], { pinned: 3 });
    expect(placeLevels(g, cols).tokens.map(t => t.level)).toEqual([3, 2]);
  });

  it('leaves depths with no role in their own column', () => {
    const cols = [col('n', 'A', 'Brand', { role: 'primitive' }), ...std.map((c, i) => ({ ...c, position: `B${i}` }))];
    expect(placeLevels(graphOf([tok('deep', 3)]), cols).tokens[0].level).toBe(3);
  });

  it('leaves tokens where they are when no column has their role', () => {
    const cols = [col('x', 'A', 'One'), col('y', 'B', 'Two'), col('z', 'C', 'Three')];
    const g = graphOf([tok('a', 0), tok('b', 1), tok('c', 2)]);
    expect(placeLevels(g, cols)).toBe(g);
  });

  it('is idempotent, and can move a token back when the roles change back', () => {
    const cols = [col('n', 'A', 'Brand', { role: 'primitive' }), col('p', 'B', 'Primitives'), col('s', 'C', 'Semantic'), col('c', 'D', 'Components')];
    const once = placeLevels(graphOf([tok('b', 1)]), cols);
    expect(once.tokens[0]).toMatchObject({ level: 2, structLevel: 1 });
    expect(placeLevels(once, cols)).toBe(once);
    const back = placeLevels(once, std);
    expect(back.tokens[0].level).toBe(1);
  });

  it('moves a set and its members together, unless a member is pinned', () => {
    const cols = [col('n', 'A', 'Brand', { role: 'primitive' }), col('p', 'B', 'Primitives'), col('s', 'C', 'Semantic'), col('c', 'D', 'Components')];
    const set = { level: 1, tokens: [tok('m1', 1), tok('m2', 1)] };
    const g = { tokens: [], collections: [set], tierOverrides: {} as Record<string, number> };
    const out = placeLevels(g, cols);
    expect(out.collections[0].level).toBe(2);
    expect(out.collections[0].tokens.map(t => t.level)).toEqual([2, 2]);
    const pinned = placeLevels({ ...g, tierOverrides: { m1: 1 } }, cols);
    expect(pinned.collections[0].level).toBe(1);
  });
});

describe('placedLevel / placementKey', () => {
  it('falls back to the depth', () => {
    expect(placedLevel(1, new Map())).toBe(1);
    expect(placedLevel(5, new Map([['component', 2]]))).toBe(5);
  });

  it('changes only when a role moves', () => {
    const a = placementKey(std);
    expect(placementKey([...std].reverse())).toBe(a);
    expect(placementKey([std[0], std[1], col('c', 'C', 'Elsewhere')])).not.toBe(a);
    expect(placementKey(std.map(c => ({ ...c, width: 300 })))).toBe(a);
  });
});

describe('placeLevels — a token dropped into a second column of the same role', () => {
  // The layout from the report: Primitives, then an "Effects" column mapped as
  // primitive. Leftmost wins, so Effects takes no inferred tokens — only what
  // the user puts there.
  const cols = [
    col('p', 'A', 'Primitives'),
    col('e', 'B', 'Effects', { role: 'primitive' }),
    col('s', 'C', 'Semantic'),
    col('c', 'D', 'Components'),
  ];

  it('keeps a shadow dropped into it, once the graph says it was pinned there', () => {
    // The host sends the pinned level (1) and lists the pin in tierOverrides.
    const g = graphOf([tok('--shadow-toolbar', 1)], { '--shadow-toolbar': 1 });
    expect(placeLevels(g, cols).tokens[0].level).toBe(1);
  });

  it('throws it back out when the pin is missing — level 1 then reads as the semantic depth', () => {
    // This is what the host used to send: the level, but not the panel's pin.
    const g = graphOf([tok('--shadow-toolbar', 1)], {});
    expect(placeLevels(g, cols).tokens[0].level).toBe(2);
  });
});

describe('placeLevels — a set dragged to a mapped column', () => {
  const cols = [
    col('p', 'A', 'Primitives'),
    col('e', 'B', 'Effects', { role: 'primitive' }),
    col('s', 'C', 'Mapped', { role: 'semantic' }),
    col('c', 'D', 'Components'),
  ];
  const members = [tok('--space-1', 2), tok('--space-2', 2)];
  const setAt = (level: number) => ({ level, tokens: members.map(m => ({ ...m, level })) });

  it('keeps the set where it was dropped once its members are pinned', () => {
    // As the host now sends it: card and members at the pinned level, pins listed.
    const g = { tokens: members, collections: [setAt(2)], tierOverrides: { '--space-1': 2, '--space-2': 2 } };
    const out = placeLevels(g, cols);
    expect(out.collections[0].level).toBe(2);
    expect(out.collections[0].tokens.map(t => t.level)).toEqual([2, 2]);
  });
});
