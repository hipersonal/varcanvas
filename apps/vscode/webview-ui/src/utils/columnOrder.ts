// The order of one column's cards (see `App.tsx`, which keeps the positions).
//
// Pure, so the ordering rules are testable without mounting the canvas.

import type { TokenEntry, SortMode } from '../types';
import { bySourcePosition } from '../../../src/lib/sourceOrder';

/**
 * What an Explicit column needs to know to lay its cards out as file groups (VAR-127):
 * which group a card is in, where that group sits in the load order, and where the
 * card sits in its file.
 */
export interface FilePlacement {
  /** The card's group — its file, or the key of the group for sets spanning files. Undefined: no group. */
  keyOf(id: string): string | undefined;
  /** Position of a group in the column: files in load order, then the rest. */
  rankOf(key: string): number;
  /** The card's place in its file; a set answers with its first member's. */
  positionOf(id: string): { fileIndex?: number; declIndex?: number } | undefined;
}

/** Lay an order out as contiguous groups, groups by rank. A card with no group keeps its place, ungrouped, at the end. */
function groupedOrder(order: readonly string[], placement: FilePlacement, kept: ReadonlySet<string>): string[] {
  const groups = new Map<string, string[]>();
  const loose: string[] = [];
  for (const id of order) {
    const key = placement.keyOf(id);
    if (key === undefined) { loose.push(id); continue; }
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(id);
  }
  const at = (id: string) => placement.positionOf(id);
  const out: string[] = [];
  for (const key of [...groups.keys()].sort((a, b) => placement.rankOf(a) - placement.rankOf(b))) {
    const ids = groups.get(key)!;
    // What the user arranged keeps its order; what is new slots in by where the files say it is.
    const settled = ids.filter(id => kept.has(id));
    const fresh = ids.filter(id => !kept.has(id)).sort((a, b) => bySourcePosition(at(a) ?? {}, at(b) ?? {}));
    const merged = [...settled];
    for (const id of fresh) {
      const next = merged.findIndex(m => bySourcePosition(at(id) ?? {}, at(m) ?? {}) < 0);
      merged.splice(next < 0 ? merged.length : next, 0, id);
    }
    out.push(...merged);
  }
  return [...out, ...loose];
}

/** How many cards at the top of an order are pinned. */
function pinnedRun(order: readonly string[], pinned: ReadonlySet<string>): number {
  let n = 0;
  while (n < order.length && pinned.has(order[n])) { n++; }
  return n;
}

/**
 * `order` with `ids` moved up to sit under the cards that are already pinned at its top, so a
 * card pinned later lands below the earlier pins. Cards not in `order` are left to
 * `buildColumnOrder`, which puts them there when they first appear.
 */
export function pinToTop(order: readonly string[], ids: ReadonlySet<string>, pinned: ReadonlySet<string>): string[] {
  const moved = order.filter(id => ids.has(id));
  if (moved.length === 0) { return [...order]; }
  const rest = order.filter(id => !ids.has(id));
  const at = pinnedRun(rest, pinned);
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

// Type-order map used by the 'category' sort mode
export const TYPE_ORDER: Record<string, number> = { color: 0, text: 1, spacing: 2 };

/**
 * Canonical column order for one level.
 * 'alpha' / 'category': always re-derives from the sorted token list (collections at end).
 * 'explicit' / 'workbench': preserve the stored order (each has its own), remove stale IDs, append new ones.
 * New tokens in Explicit come in source order — file load order, then position in the file (VAR-191)
 * — so a column with no stored order lists exactly what the files say.
 * In Workbench a card that is pinned when it first appears goes to the top, below the pins already
 * there; once the column has an order (the user has dragged, or pinned onto it: `pinToTop`), that
 * order is the user's and is kept.
 */
export function buildColumnOrder(
  individualTokens: TokenEntry[],
  collectionIds: string[],
  storedOrder: string[],
  sortMode: SortMode,
  placement?: FilePlacement,
  pinned?: ReadonlySet<string>,
): string[] {
  const individualIds  = individualTokens.map(t => t.name);
  const allCurrentIds  = new Set([...individualIds, ...collectionIds]);

  if (sortMode !== 'explicit' && sortMode !== 'workbench') {
    const sorted = [...individualTokens];
    if (sortMode === 'alpha') {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      sorted.sort((a, b) => {
        const ta = TYPE_ORDER[a.type ?? ''] ?? 3;
        const tb = TYPE_ORDER[b.type ?? ''] ?? 3;
        return ta !== tb ? ta - tb : a.name.localeCompare(b.name);
      });
    }
    return [...sorted.map(t => t.name), ...collectionIds];
  }

  // Explicit: keep existing drag order, drop stale IDs, insert new tokens before
  // the first collection, append new collections at the end.
  const kept         = storedOrder.filter(id => allCurrentIds.has(id));
  const firstCollPos = kept.findIndex(id => collectionIds.includes(id));
  const insertPos    = firstCollPos === -1 ? kept.length : firstCollPos;
  const fresh          = individualTokens.filter(t => !kept.includes(t.name));
  if (sortMode === 'explicit') { fresh.sort(bySourcePosition); }
  const raised         = (id: string) => sortMode === 'workbench' && !!pinned?.has(id);
  const newIndividual  = fresh.map(t => t.name).filter(id => !raised(id));
  const newCollections = collectionIds.filter(id => !kept.includes(id) && !raised(id));
  const flat = [
    ...kept.slice(0, insertPos),
    ...newIndividual,
    ...kept.slice(insertPos),
    ...newCollections,
  ];
  // Pinned and new to the column: up with the other pins.
  const newPinned = [...fresh.map(t => t.name), ...collectionIds.filter(id => !kept.includes(id))].filter(raised);
  if (newPinned.length > 0) { flat.splice(pinnedRun(flat, pinned!), 0, ...newPinned); }
  // An Explicit column is drawn as file groups, so each file's cards — sets among them —
  // sit together, the groups in load order (VAR-127).
  return sortMode === 'explicit' && placement ? groupedOrder(flat, placement, new Set(kept)) : flat;
}
