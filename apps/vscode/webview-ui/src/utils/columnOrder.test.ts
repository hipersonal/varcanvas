import { describe, it, expect } from 'vitest';
import { buildColumnOrder, pinToTop } from './columnOrder';
import type { TokenEntry } from '../types';

const tok = (name: string, type: TokenEntry['type'] = 'color'): TokenEntry =>
  ({ name, rawValue: '#000', refs: [], file: 'a.css', level: 0, type }) as TokenEntry;

describe('buildColumnOrder', () => {
  const tokens = [tok('--b'), tok('--a', 'spacing'), tok('--c', 'text')];

  it('sorts Alphanumeric by name, collections last', () => {
    expect(buildColumnOrder(tokens, ['set'], [], 'alpha')).toEqual(['--a', '--b', '--c', 'set']);
  });

  it('sorts Category by kind of token, then name', () => {
    expect(buildColumnOrder(tokens, [], [], 'category')).toEqual(['--b', '--c', '--a']);
  });

  it('keeps the stored order in Explicit and drops stale ids', () => {
    expect(buildColumnOrder(tokens, [], ['--c', 'gone', '--b', '--a'], 'explicit')).toEqual(['--c', '--b', '--a']);
  });

  it('puts new tokens before the first collection and new collections last in Explicit', () => {
    expect(buildColumnOrder([tok('--x'), tok('--new')], ['s1', 's2'], ['--x', 's1'], 'explicit'))
      .toEqual(['--x', '--new', 's1', 's2']);
  });

  it('treats Workbench like Explicit, with its own stored order', () => {
    expect(buildColumnOrder(tokens, [], ['--a', '--c', '--b'], 'workbench')).toEqual(['--a', '--c', '--b']);
  });
});

describe('buildColumnOrder — Explicit is source order (VAR-191)', () => {
  const at = (name: string, fileIndex?: number, declIndex?: number): TokenEntry =>
    ({ ...tok(name), fileIndex, declIndex }) as TokenEntry;

  it('lists a column nobody dragged by file load order, then position in the file', () => {
    // Arrival order is the scan order: colours.css (1) before base.css (0), and out of order inside.
    const tokens = [at('--c2', 1, 1), at('--b1', 0, 1), at('--c1', 1, 0), at('--b0', 0, 0)];
    expect(buildColumnOrder(tokens, [], [], 'explicit')).toEqual(['--b0', '--b1', '--c1', '--c2']);
  });

  it('follows the files when their order changes', () => {
    const tokens = [at('--a', 0, 0), at('--b', 1, 0)];
    expect(buildColumnOrder(tokens, [], [], 'explicit')).toEqual(['--a', '--b']);
    const swapped = [at('--a', 1, 0), at('--b', 0, 0)];
    expect(buildColumnOrder(swapped, [], [], 'explicit')).toEqual(['--b', '--a']);
  });

  it('keeps an empty file from disturbing its neighbours', () => {
    // File 1 is empty: no token carries fileIndex 1, so the gap changes nothing.
    const tokens = [at('--z', 2, 0), at('--a', 0, 0)];
    expect(buildColumnOrder(tokens, [], [], 'explicit')).toEqual(['--a', '--z']);
  });

  it('puts tokens with no position after those that have one, in arrival order', () => {
    const tokens = [at('--new1'), at('--b', 0, 1), at('--new2'), at('--a', 0, 0)];
    expect(buildColumnOrder(tokens, [], [], 'explicit')).toEqual(['--a', '--b', '--new1', '--new2']);
  });

  it('sorts only the tokens that are new to a dragged column', () => {
    const tokens = [at('--x', 0, 5), at('--fresh2', 0, 2), at('--fresh1', 0, 1)];
    expect(buildColumnOrder(tokens, [], ['--x'], 'explicit')).toEqual(['--x', '--fresh1', '--fresh2']);
  });

  it('leaves Workbench new tokens in arrival order', () => {
    const tokens = [at('--b', 0, 1), at('--a', 0, 0)];
    expect(buildColumnOrder(tokens, [], [], 'workbench')).toEqual(['--b', '--a']);
  });
});

describe('buildColumnOrder — file groups (VAR-127)', () => {
  const tok = (name: string, file: string, fileIndex: number, declIndex: number) =>
    ({ name, rawValue: '1', refs: [], file, level: 0, fileIndex, declIndex }) as never;
  const place = (keys: Record<string, string>, pos: Record<string, [number, number]>, rank: Record<string, number>) => ({
    keyOf: (id: string) => keys[id],
    rankOf: (key: string) => rank[key] ?? 99,
    positionOf: (id: string) => (pos[id] ? { fileIndex: pos[id][0], declIndex: pos[id][1] } : undefined),
  });
  const a1 = tok('--a1', 'a.css', 0, 0), a2 = tok('--a2', 'a.css', 0, 1), b1 = tok('--b1', 'b.css', 1, 0), b2 = tok('--b2', 'b.css', 1, 1);
  const keys = { '--a1': 'a.css', '--a2': 'a.css', '--b1': 'b.css', '--b2': 'b.css', '--set': 'b.css', '--multi': '\u0000multiple' };
  const pos = { '--a1': [0, 0], '--a2': [0, 1], '--b1': [1, 0], '--b2': [1, 1], '--set': [1, 2], '--multi': [0, 9] } as Record<string, [number, number]>;
  const rank = { 'a.css': 0, 'b.css': 1, '\u0000multiple': 100 };

  it('puts each file\'s cards together, the files in load order', () => {
    const order = buildColumnOrder([b1, a1, b2, a2], [], [], 'explicit', place(keys, pos, rank));
    expect(order).toEqual(['--a1', '--a2', '--b1', '--b2']);
  });

  it('sits a set in its file\'s group, where the files say, and a set across files last', () => {
    const order = buildColumnOrder([a1, b1], ['--set', '--multi'], [], 'explicit', place(keys, pos, rank));
    expect(order).toEqual(['--a1', '--b1', '--set', '--multi']);
  });

  it('keeps what the user arranged within a group, and slots a new card in by its place in the file', () => {
    const order = buildColumnOrder([a1, a2, b1, b2], [], ['--a2', '--a1', '--b1'], 'explicit', place(keys, pos, rank));
    expect(order).toEqual(['--a2', '--a1', '--b1', '--b2']);
  });

  it('gathers a stored order that had a file\'s cards apart', () => {
    const order = buildColumnOrder([a1, a2, b1], [], ['--a1', '--b1', '--a2'], 'explicit', place(keys, pos, rank));
    expect(order).toEqual(['--a1', '--a2', '--b1']);
  });

  it('leaves a card with no group where it was, ungrouped, at the end', () => {
    const order = buildColumnOrder([a1, tok('--new', 'z.css', 9, 0), b1], [], [], 'explicit', place({ ...keys, '--new': undefined as never }, pos, rank));
    expect(order).toEqual(['--a1', '--b1', '--new']);
  });

  it('does not group the other criteria', () => {
    expect(buildColumnOrder([b1, a1], [], [], 'alpha', place(keys, pos, rank))).toEqual(['--a1', '--b1']);
    expect(buildColumnOrder([b1, a1], [], ['--b1', '--a1'], 'workbench', place(keys, pos, rank))).toEqual(['--b1', '--a1']);
  });
});

describe('buildColumnOrder — Workbench puts pinned cards on top', () => {
  const tokens = [tok('--a'), tok('--b'), tok('--c'), tok('--d')];
  const pins = (...names: string[]) => new Set(names);

  it('puts a pinned card that is new to the column at the top', () => {
    expect(buildColumnOrder(tokens, [], [], 'workbench', undefined, pins('--c'))).toEqual(['--c', '--a', '--b', '--d']);
  });

  it('puts a pinned set, new to the column, up there too, below the pinned tokens', () => {
    expect(buildColumnOrder(tokens, ['set'], [], 'workbench', undefined, pins('set', '--d')))
      .toEqual(['--d', 'set', '--a', '--b', '--c']);
  });

  it('puts a new pinned card under the pins already at the top, not above them', () => {
    expect(buildColumnOrder(tokens, [], ['--b', '--a'], 'workbench', undefined, pins('--b', '--d')))
      .toEqual(['--b', '--d', '--a', '--c']);
  });

  it('keeps an arrangement the user made, a pinned card dragged down included', () => {
    expect(buildColumnOrder(tokens, [], ['--a', '--b', '--c', '--d'], 'workbench', undefined, pins('--c')))
      .toEqual(['--a', '--b', '--c', '--d']);
  });

  it('is only Workbench: Alphanumeric and Explicit ignore pins', () => {
    expect(buildColumnOrder(tokens, [], [], 'alpha', undefined, pins('--c'))).toEqual(['--a', '--b', '--c', '--d']);
    expect(buildColumnOrder(tokens, [], ['--a', '--b'], 'explicit', undefined, pins('--c'))).toEqual(['--a', '--b', '--c', '--d']);
  });
});

describe('pinToTop', () => {
  const order = ['--a', '--b', '--c', '--d'];

  it('moves a card to the top', () => {
    expect(pinToTop(order, new Set(['--c']), new Set())).toEqual(['--c', '--a', '--b', '--d']);
  });

  it('puts it under the cards already pinned at the top, and above the rest', () => {
    expect(pinToTop(order, new Set(['--d']), new Set(['--a', '--c']))).toEqual(['--a', '--d', '--b', '--c']);
    expect(pinToTop(['--a', '--b', '--c', '--d'], new Set(['--d']), new Set(['--a', '--b']))).toEqual(['--a', '--b', '--d', '--c']);
  });

  it('keeps several cards in the order they had', () => {
    expect(pinToTop(order, new Set(['--d', '--b']), new Set())).toEqual(['--b', '--d', '--a', '--c']);
  });

  it('leaves an order alone when none of the cards are in it', () => {
    expect(pinToTop(order, new Set(['--z']), new Set())).toEqual(order);
  });
});
