// Column operations from the column header's "More" menu.
//
// A column is a tier level, and a token's column is its level — the structural
// depth from its reference chain, or the tier override that pins it. So every
// operation here is expressed as a new level per token, applied as tier
// overrides: nothing is written to a token file, tokens stay where they are
// declared. It is a sorting action.
//
//   move   — swap a column with its neighbour. Both columns' tokens trade
//            levels, and everything the view keeps per column (title, sort
//            criterion, width, explicit order, target folder) trades with them.
//   merge  — send every token in a column to its neighbour, then remove the
//            emptied column: every column past it shifts down one. The
//            neighbour keeps its own title and settings.
//   insert — add a new, empty column immediately before or after this one.
//            Every column from the insertion point onward (this one too, for
//            "before") shifts up by one, via the same tier-override mechanism
//            as move/merge — no file is touched. This replaces VAR-162's
//            original restriction to appending after the last column: it can
//            now land before Primitives, between any two tiers, or after the
//            last one.
//
// Pure functions only, so the arithmetic is testable without the canvas.

import type { CollectionEntry, TokenEntry } from '../types';

export type ColumnAction =
  | 'moveLeft' | 'moveRight' | 'mergeLeft' | 'mergeRight' | 'insertLeft' | 'insertRight' | 'delete';

/** One token's tier change — the same shape the Promote undo entry uses. */
export interface LevelChange {
  tokenName: string;
  /** The override in force before; undefined when the token had none. */
  oldLevel?: number;
  newLevel?: number;
}

/**
 * Whether `action` is possible on column `level` of a canvas with columns
 * 0..maxLevel. Insert has no edge to respect — a column can always gain a new
 * neighbour on either side, including before column 0 or after maxLevel.
 */
export function canApply(action: ColumnAction, level: number, maxLevel: number): boolean {
  if (action === 'insertLeft' || action === 'insertRight' || action === 'delete') { return true; }
  return action === 'moveLeft' || action === 'mergeLeft' ? level > 0 : level < maxLevel;
}

/**
 * The column every token is DRAWN in. A collection member sits in its card's
 * column even if its own level differs, and it is the drawn column the user
 * is acting on — so members follow their card.
 */
export function displayedLevels(
  tokens: TokenEntry[],
  collections: CollectionEntry[],
): Map<string, number> {
  const levels = new Map<string, number>();
  for (const t of tokens) { levels.set(t.name, t.level); }
  for (const c of collections) {
    for (const t of c.tokens) { levels.set(t.name, c.level); }
  }
  return levels;
}

/** Where old column `i` ends up after `action` on column `level`; undefined when it is removed. */
export function columnIndexAfter(action: ColumnAction, level: number, i: number): number | undefined {
  switch (action) {
    case 'moveLeft':  return i === level ? level - 1 : i === level - 1 ? level : i;
    case 'moveRight': return i === level ? level + 1 : i === level + 1 ? level : i;
    case 'mergeLeft':
    case 'mergeRight':
    case 'delete':
      return i === level ? undefined : i > level ? i - 1 : i;
    // The new column lands at `level` (before) or `level + 1` (after); nothing
    // is removed, so every other column just shifts out of its way.
    case 'insertLeft':  return i >= level ? i + 1 : i;
    case 'insertRight': return i > level ? i + 1 : i;
  }
}

/** Where a token currently in column `i` ends up. Unlike the column itself, a merged column's tokens survive. */
function tokenLevelAfter(action: ColumnAction, level: number, i: number): number {
  if (i === level && action === 'mergeLeft')  { return level - 1; }
  if (i === level && action === 'mergeRight') { return level; }      // joins level+1, which shifts down into level
  return columnIndexAfter(action, level, i)!;
}

/** New level for every token that moves. Tokens that stay put are left out, so no redundant override is created. */
export function planLevels(
  levels: Map<string, number>,
  action: ColumnAction,
  level: number,
): Map<string, number> {
  const next = new Map<string, number>();
  for (const [name, i] of levels) {
    const to = tokenLevelAfter(action, level, i);
    if (to !== i) { next.set(name, to); }
  }
  return next;
}

/**
 * Re-key per-column view state (title, sort criterion, width, explicit order,
 * target folder) to follow the columns. On a merge the removed column's entry
 * is dropped, or combined into the surviving neighbour's when `merge` is given.
 */
export function remapColumns<T>(
  byColumn: Map<number, T>,
  action: ColumnAction,
  level: number,
  merge?: (target: T | undefined, source: T | undefined) => T | undefined,
): Map<number, T> {
  const next = new Map<number, T>();
  for (const [i, value] of byColumn) {
    const to = columnIndexAfter(action, level, i);
    if (to !== undefined) { next.set(to, value); }
  }
  if (merge && (action === 'mergeLeft' || action === 'mergeRight')) {
    const target  = action === 'mergeLeft' ? level - 1 : level + 1;
    const landing = columnIndexAfter(action, level, target)!;
    const merged  = merge(byColumn.get(target), byColumn.get(level));
    if (merged === undefined) { next.delete(landing); } else { next.set(landing, merged); }
  }
  return next;
}

/**
 * Apply level changes to the local graph so the canvas moves at once, before
 * the host's recomputed graph arrives. The host's push is authoritative and
 * overwrites this; they agree, since both place a token at its override.
 */
export function applyLevels<G extends {
  tokens: TokenEntry[];
  collections: CollectionEntry[];
  tierOverrides?: Record<string, number>;
}>(graph: G, changes: LevelChange[]): G {
  const to = new Map(changes.map(c => [c.tokenName, c.newLevel]));
  const levelOf = (t: TokenEntry) => (to.has(t.name) ? to.get(t.name) : undefined) ?? t.level;
  const tierOverrides = { ...(graph.tierOverrides ?? {}) };
  for (const c of changes) {
    if (c.newLevel === undefined) { delete tierOverrides[c.tokenName]; }
    else { tierOverrides[c.tokenName] = c.newLevel; }
  }
  return {
    ...graph,
    tokens: graph.tokens.map(t => (to.has(t.name) ? { ...t, level: levelOf(t) } : t)),
    collections: graph.collections.map(c => {
      const moved = c.tokens.find(t => to.has(t.name));
      if (!moved) { return c; }
      return { ...c, level: levelOf(moved), tokens: c.tokens.map(t => ({ ...t, level: levelOf(t) })) };
    }),
    tierOverrides,
  };
}
