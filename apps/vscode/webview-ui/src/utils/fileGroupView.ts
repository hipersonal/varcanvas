// What the canvas needs to draw file groups (VAR-127, VAR-128), apart from the
// arithmetic of where they go (columnRows.ts): which group a card is in, what the label
// says, which folded groups a selection opens, and where lines to a folded group end.
//
// Pure, so the rules are tested without mounting the canvas.

import type { Node } from '@xyflow/react';
import type { CollectionEntry, TokenEntry } from '../types';
import type { FileGroupNodeData } from '../components/FileGroupNode';
import { FILE_GROUP_PAD_X, MULTIPLE_FILES, type GroupBlock } from './columnRows';
import { bySourcePosition } from '../../../src/lib/sourceOrder';
import { displayPath, type PathDisplay } from './filePath';
import { groupZ } from './buildEdges';

/** Node id of a group. Token ids start with `--` and set ids with `--`, so these cannot clash. */
export const groupNodeId = (level: number, key: string) => `fg:${level}:${key}`;

/** The key a folded group is remembered by: its column's id (not its position, which moves) and its file. */
export const groupStateKey = (columnId: string, key: string) => `${columnId}|${key}`;

/**
 * The group a card belongs to: its file, or {@link MULTIPLE_FILES} for a set whose members
 * are declared in more than one. A card the graph does not know has none.
 */
export function fileKeyOfCard(
  id: string, collections: ReadonlyMap<string, CollectionEntry>, tokens: ReadonlyMap<string, TokenEntry>,
): string | undefined {
  const set = collections.get(id);
  if (set) {
    const files = new Set(set.tokens.map(t => t.file));
    return files.size === 1 ? [...files][0] : files.size === 0 ? set.file : MULTIPLE_FILES;
  }
  return tokens.get(id)?.file;
}

/** Where a card is in its file: a token's own place, a set's first member's. */
export function positionOfCard(
  id: string, collections: ReadonlyMap<string, CollectionEntry>, tokens: ReadonlyMap<string, TokenEntry>,
): { fileIndex?: number; declIndex?: number } | undefined {
  const set = collections.get(id);
  const entry = set ? [...set.tokens].sort(bySourcePosition)[0] : tokens.get(id);
  return entry ? { fileIndex: entry.fileIndex, declIndex: entry.declIndex } : undefined;
}

/** How many tokens a card stands for: one, or every member of a set. */
export const tokensIn = (id: string, collections: ReadonlyMap<string, CollectionEntry>): number =>
  collections.get(id)?.tokens.length ?? 1;

/** The token names a card stands for, in order: a set is all its members. */
export const namesOfCard = (id: string, collections: ReadonlyMap<string, CollectionEntry>): string[] =>
  collections.get(id)?.tokens.map(t => t.name) ?? [id];

/** Tokens per file, across the whole graph — the second counter of a group. */
export function tokensPerFile(tokens: readonly TokenEntry[]): Map<string, number> {
  const names = new Map<string, Set<string>>();
  for (const t of tokens) { (names.get(t.file) ?? names.set(t.file, new Set()).get(t.file)!).add(t.name); }
  return new Map([...names].map(([file, set]) => [file, set.size] as const));
}

/**
 * The folded groups a selection, a highlighted chain or a search opens (VAR-128): a
 * folded group that holds a card the user is looking at would hide it. They fold back by
 * themselves when that stops, which is why this is derived rather than stored — and a
 * group the user opened by hand is not in `folded` at all, so it stays open.
 *
 * `cards` are the column's cards with their group; `active` is the ids in play, or `all`
 * when a search or filter is narrowing the canvas to what it found.
 */
export function groupsToOpen(
  cards: ReadonlyArray<{ id: string; groupKey: string }>, folded: ReadonlySet<string>, active: ReadonlySet<string> | 'all',
): Set<string> {
  const out = new Set<string>();
  for (const { id, groupKey } of cards) {
    if (folded.has(groupKey) && (active === 'all' || active.has(id))) { out.add(groupKey); }
  }
  return out;
}

/** The ids of the cards, and the names inside sets, that a folded group stands in for. */
export function foldedMembers(block: GroupBlock, collections: ReadonlyMap<string, CollectionEntry>): string[] {
  return block.ids.flatMap(id => [id, ...(collections.get(id)?.tokens.map(t => t.name) ?? [])]);
}

/** Where lines go while their card is folded away: card id (and the names inside a set) → the group. */
export function foldedInto(
  level: number, blocks: readonly GroupBlock[], collections: ReadonlyMap<string, CollectionEntry>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const block of blocks) {
    if (!block.collapsed) { continue; }
    for (const id of foldedMembers(block, collections)) { out.set(id, groupNodeId(level, block.key)); }
  }
  return out;
}

/** The group nodes of one column: a panel behind the cards, or one card when folded. */
export function groupNodes(opts: {
  level: number; blocks: readonly GroupBlock[]; x: number; cardWidth: number;
  collections: ReadonlyMap<string, CollectionEntry>; totals: ReadonlyMap<string, number>;
  pathMode: PathDisplay; hoveredId?: string | null;
  /** Group ids an @import line is drawn to (VAR-172): their outline takes the line's colour. */
  chained?: ReadonlySet<string>;
  onToggle: (level: number, key: string, all: boolean) => void; onCyclePath: () => void;
  /** Hidden in the column's order by a filter or a ghost: a group with nothing visible is not drawn. */
  isHidden?: (id: string) => boolean;
}): Node<FileGroupNodeData>[] {
  const { level, blocks, x, cardWidth, collections, totals, pathMode, hoveredId, chained, onToggle, onCyclePath } = opts;
  return blocks.map(block => {
    const multiple = block.key === MULTIPLE_FILES;
    const id = groupNodeId(level, block.key);
    return {
      id,
      type: 'fileGroupNode',
      position: { x: x - FILE_GROUP_PAD_X, y: block.top },
      draggable: false, selectable: false, focusable: false, deletable: false, connectable: false,
      zIndex: groupZ(hoveredId === id),
      style: { width: cardWidth + 2 * FILE_GROUP_PAD_X, height: block.height, transition: 'transform 0.2s ease-out' },
      data: {
        label:    multiple ? '' : displayPath(block.key, pathMode),
        title:    multiple ? '' : block.key,
        multiple,
        inColumn: block.ids.reduce((n, cardId) => n + tokensIn(cardId, collections), 0),
        ...(multiple ? {} : { inFile: totals.get(block.key) ?? 0 }),
        collapsed: block.collapsed,
        hovered:   hoveredId === id,
        ...(chained?.has(id) ? { chained: true } : {}),
        ...(block.collapsed ? { folded: foldedMembers(block, collections) } : {}),
        onToggle:    (all: boolean) => onToggle(level, block.key, all),
        onCyclePath,
      },
    };
  });
}

/** Where a column ends, without laying it out: the groups' own space, plus any ungrouped cards. For the "+" below it. */
export function groupedBottom(
  cards: ReadonlyArray<{ key: string | undefined; slot: number }>, isCollapsed: (key: string) => boolean,
  header: number, footer: number, collapsedSlot: number,
): number {
  const perGroup = new Map<string, number>();
  let loose = 0;
  for (const { key, slot } of cards) {
    if (key === undefined) { loose += slot; } else { perGroup.set(key, (perGroup.get(key) ?? 0) + slot); }
  }
  let at = loose;
  for (const [key, slots] of perGroup) { at += isCollapsed(key) ? collapsedSlot : header + slots + footer; }
  return at;
}

/** A group node with its @import outline on or off (VAR-172); the same node when nothing changes. */
export function withChained<N extends Node<FileGroupNodeData>>(node: N, chained: boolean): N {
  if (!!node.data.chained === chained) { return node; }
  const { chained: _was, ...data } = node.data;
  return { ...node, data: chained ? { ...data, chained: true } : data };
}
