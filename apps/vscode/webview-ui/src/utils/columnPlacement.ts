// Which column a token is drawn in, once columns have roles (VAR-167).
//
// The inference puts a token at a structural depth: 0 for something with no
// reference, 1 for something that references only those, and so on. Depths 0,
// 1 and 2 are the primitive, semantic and component tiers. A column mapped as
// one of those roles receives that tier's tokens; with several columns of one
// role, the leftmost does.
//
// A token the user has pinned to a column (a tier override) stays where it was
// put: an override is the user's own placement, and it names a column by its
// position. Depths past 2 have no role and keep their own column, as before.
//
// Pure, and idempotent: the depth a token was inferred at is kept on it
// (`structLevel`), so placing an already placed graph again changes nothing.

import type { ColumnRecord, ColumnRole } from '../../../src/lib/columns';
import { effectiveRole, roleOfDepth, tiersOf } from '../../../src/lib/columns';

interface Leveled { name?: string; level: number; structLevel?: number }

/** Rank of the leftmost tier column mapped as each role. */
export function roleRanks(cols: readonly ColumnRecord[]): Map<ColumnRole, number> {
  const out = new Map<ColumnRole, number>();
  tiersOf(cols).forEach((c, rank) => {
    const role = effectiveRole(c);
    if (role && !out.has(role)) { out.set(role, rank); }
  });
  return out;
}

/** The rank an inferred depth is drawn at, or the depth itself when no column takes it. */
export function placedLevel(depth: number, ranks: ReadonlyMap<ColumnRole, number>): number {
  const role = roleOfDepth(depth);
  return (role && ranks.get(role)) ?? depth;
}

/** A string that changes exactly when placement would — to key an effect on. */
export function placementKey(cols: readonly ColumnRecord[]): string {
  return [...roleRanks(cols)].map(([role, rank]) => `${role}:${rank}`).sort().join(',');
}

export function placeLevels<
  T extends Leveled,
  C extends Leveled & { tokens: T[] },
  G extends { tokens: T[]; collections: C[]; tierOverrides?: Record<string, number> },
>(graph: G, cols: readonly ColumnRecord[]): G {
  const ranks = roleRanks(cols);
  const pinned = graph.tierOverrides ?? {};
  let changed = false;

  const place = <X extends Leveled>(x: X, isPinned: boolean): X => {
    const depth = x.structLevel ?? x.level;
    const level = isPinned ? x.level : placedLevel(depth, ranks);
    // Remember the depth the first time something moves, so it can move back.
    const structLevel = x.structLevel ?? (level !== depth ? depth : undefined);
    if (level === x.level && structLevel === x.structLevel) { return x; }
    changed = true;
    return { ...x, level, ...(structLevel !== undefined ? { structLevel } : {}) };
  };

  const tokens = graph.tokens.map(t => place(t, t.name !== undefined && t.name in pinned));
  const collections = graph.collections.map(c => {
    // A set follows its members: pinned if any member is.
    const isPinned = c.tokens.some(t => t.name !== undefined && t.name in pinned);
    const placed = place(c, isPinned);
    if (placed.level === c.level && placed === c) { return c; }
    return { ...placed, tokens: placed.tokens.map(t => (t.level === placed.level ? t : { ...t, level: placed.level })) };
  });

  return changed ? { ...graph, tokens, collections } : graph;
}
