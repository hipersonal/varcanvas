import { GROUP_HOVER_Z, GROUP_Z } from './buildEdges';
import { describe, it, expect } from 'vitest';
import type { CollectionEntry, TokenEntry } from '../types';
import { FILE_GROUP_COLLAPSED_SLOT, FILE_GROUP_FOOTER_H, FILE_GROUP_HEADER_H, MULTIPLE_FILES, layoutColumn } from './columnRows';
import {
  fileKeyOfCard, foldedInto, foldedMembers, groupNodeId, groupNodes, groupedBottom, groupStateKey, groupsToOpen,
  namesOfCard, tokensIn, tokensPerFile, withChained,
} from './fileGroupView';

const tok = (name: string, file: string): TokenEntry => ({ name, rawValue: '1', refs: [], file, level: 0 });
const set = (id: string, files: string[]): CollectionEntry => ({
  id, prefix: id, label: id, tokens: files.map((f, i) => tok(`${id}-${i}`, f)), type: 'color', level: 0, file: files[0],
});
const tokens = new Map([['--a', tok('--a', 'a.css')], ['--b', tok('--b', 'b.css')]]);
const collections = new Map([['--one', set('--one', ['a.css', 'a.css'])], ['--many', set('--many', ['a.css', 'b.css'])]]);

describe('fileKeyOfCard', () => {
  it('is the token\'s file, the set\'s when all its members share one, and the multiple-files group otherwise', () => {
    expect(fileKeyOfCard('--a', collections, tokens)).toBe('a.css');
    expect(fileKeyOfCard('--one', collections, tokens)).toBe('a.css');
    expect(fileKeyOfCard('--many', collections, tokens)).toBe(MULTIPLE_FILES);
    expect(fileKeyOfCard('--nope', collections, tokens)).toBeUndefined();
  });
});

describe('what a card stands for', () => {
  it('counts a token as one and a set as its members, and names them in order', () => {
    expect(tokensIn('--a', collections)).toBe(1);
    expect(tokensIn('--one', collections)).toBe(2);
    expect(namesOfCard('--one', collections)).toEqual(['--one-0', '--one-1']);
    expect(namesOfCard('--a', collections)).toEqual(['--a']);
  });
  it('counts a file\'s tokens once each across the graph', () => {
    const rows = [tok('--a', 'a.css'), tok('--a', 'a.css'), tok('--c', 'a.css'), tok('--b', 'b.css')];
    expect([...tokensPerFile(rows)]).toEqual([['a.css', 2], ['b.css', 1]]);
  });
});

describe('groupsToOpen', () => {
  const cards = [{ id: '--a', groupKey: 'c|a.css' }, { id: '--b', groupKey: 'c|b.css' }];
  it('opens a folded group that holds something in play, and no other', () => {
    expect([...groupsToOpen(cards, new Set(['c|a.css', 'c|b.css']), new Set(['--a']))]).toEqual(['c|a.css']);
  });
  it('opens every folded group when a search is narrowing the canvas', () => {
    expect([...groupsToOpen(cards, new Set(['c|a.css', 'c|b.css']), 'all')].sort()).toEqual(['c|a.css', 'c|b.css']);
  });
  it('leaves a group the user opened by hand, which is not in the folded set', () => {
    expect([...groupsToOpen(cards, new Set(['c|b.css']), new Set(['--a']))]).toEqual([]);
  });
});

describe('folded groups', () => {
  const l = layoutColumn(['--a', '--one', '--b'], () => 74, { fileOf: id => fileKeyOfCard(id, collections, tokens), isCollapsed: k => k === 'a.css' });
  it('stand in for the cards, and the names inside sets, folded into them', () => {
    expect(foldedMembers(l.groups[0], collections)).toEqual(['--a', '--one', '--one-0', '--one-1']);
    const into = foldedInto(2, l.groups, collections);
    expect(into.get('--one-1')).toBe(groupNodeId(2, 'a.css'));
    expect(into.has('--b')).toBe(false);
  });
});

describe('groupNodes', () => {
  const l = layoutColumn(['--a', '--b'], () => 74, { fileOf: id => fileKeyOfCard(id, collections, tokens), isCollapsed: () => false });
  const opts = {
    level: 1, blocks: l.groups, x: 400, cardWidth: 240, collections, totals: new Map([['a.css', 4], ['b.css', 1]]),
    pathMode: 'short' as const, onToggle: () => {}, onCyclePath: () => {},
  };
  it('puts a panel behind the cards of each file, wider than they are', () => {
    const [a] = groupNodes(opts);
    expect(a).toMatchObject({ id: 'fg:1:a.css', type: 'fileGroupNode', position: { x: 391, y: 0 }, zIndex: -1, draggable: false });
    expect(a.style).toMatchObject({ width: 258, height: l.groups[0].height });
    expect(a.data).toMatchObject({ label: 'a.css', title: 'a.css', inColumn: 1, inFile: 4, collapsed: false, multiple: false });
  });
  it('says tokens in the column over tokens in the file, and marks the one that is hovered', () => {
    const [, b] = groupNodes({ ...opts, hoveredId: 'fg:1:b.css' });
    expect(b.data).toMatchObject({ inColumn: 1, inFile: 1, hovered: true });
  });
  it('raises only the hovered group over the lines, and the rest stay behind them', () => {
    const [a, b] = groupNodes({ ...opts, hoveredId: 'fg:1:b.css' });
    expect(b.zIndex).toBe(GROUP_HOVER_Z);
    expect(a.zIndex).toBe(GROUP_Z);
  });
  it('marks the groups an @import line is drawn to, and only those (VAR-172)', () => {
    const [a, b] = groupNodes({ ...opts, chained: new Set(['fg:1:b.css']) });
    expect(a.data.chained).toBeUndefined();
    expect(b.data.chained).toBe(true);
  });
  it('turns the @import outline on and off on a built node, keeping the node when nothing changes', () => {
    const [a] = groupNodes(opts);
    expect(withChained(a, false)).toBe(a);
    const on = withChained(a, true);
    expect(on.data.chained).toBe(true);
    expect(withChained(on, true)).toBe(on);
    expect(withChained(on, false).data.chained).toBeUndefined();
  });
  it('lists what a folded group hides', () => {
    const folded = layoutColumn(['--a'], () => 74, { fileOf: () => 'a.css', isCollapsed: () => true });
    const [g] = groupNodes({ ...opts, blocks: folded.groups });
    expect(g.data.folded).toEqual(['--a']);
  });
  it('has no file to name for the group of sets that span files', () => {
    const m = layoutColumn(['--many'], () => 74, { fileOf: () => MULTIPLE_FILES, isCollapsed: () => false });
    const [g] = groupNodes({ ...opts, blocks: m.groups });
    expect(g.data).toMatchObject({ multiple: true, inColumn: 2 });
    expect(g.data.inFile).toBeUndefined();
  });
  it('is keyed by column id, not position, when remembered', () => {
    expect(groupStateKey('col-9', 'a.css')).toBe('col-9|a.css');
  });
});

describe('groupedBottom', () => {
  it('is the column\'s end without laying it out — the same as layoutColumn finds', () => {
    const files: Record<string, string | undefined> = { a1: 'a', a2: 'a', b1: 'b', x: undefined };
    const order = ['a1', 'a2', 'b1', 'x'];
    for (const folded of [[], ['a'], ['b'], ['a', 'b']]) {
      const layout = layoutColumn(order, () => 74, { fileOf: id => files[id], isCollapsed: k => folded.includes(k) });
      const bottom = groupedBottom(order.map(id => ({ key: files[id], slot: 74 })), k => folded.includes(k), FILE_GROUP_HEADER_H, FILE_GROUP_FOOTER_H, FILE_GROUP_COLLAPSED_SLOT);
      expect(bottom).toBe(layout.bottom);
    }
  });
});
