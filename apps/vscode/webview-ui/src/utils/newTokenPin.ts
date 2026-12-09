// A token that was just created has to be seen and edited, whatever the canvas is
// filtered to. Its name is pinned: category, keyword, file, variant and isolation
// filters all let it through. The pin lasts until the user changes a filter, so
// the new token is never what an active filter hides, and never what one keeps.

import type { CollectionEntry, TokenEntry } from '../types';

/** The pins with one added. */
export function pinToken(pins: ReadonlySet<string>, name: string): Set<string> {
  return new Set(pins).add(name);
}

/** A pinned token that was renamed (the first thing a new token gets) stays pinned under its new name. */
export function renamePin(pins: ReadonlySet<string>, from: string, to: string): ReadonlySet<string> {
  if (!pins.has(from) || from === to) { return pins; }
  const next = new Set(pins);
  next.delete(from);
  next.add(to);
  return next;
}

/**
 * `shown` with every pinned token that a filter took out put back, taken from
 * `all`. Returns `shown` itself when nothing is missing, so memos keyed on it
 * hold.
 */
export function withPinned(shown: TokenEntry[], all: TokenEntry[], pins: ReadonlySet<string>): TokenEntry[] {
  if (pins.size === 0) { return shown; }
  const have = new Set(shown.map(t => t.name));
  const back = all.filter(t => pins.has(t.name) && !have.has(t.name));
  return back.length === 0 ? shown : [...shown, ...back];
}

/**
 * {@link withPinned} for sets: a pinned set is on the canvas whatever the filters say, as a pinned
 * token is. A set is pinned by its card's id, which no token name can be (a set's id is its prefix).
 */
export function withPinnedSets(shown: CollectionEntry[], all: CollectionEntry[], pins: ReadonlySet<string>): CollectionEntry[] {
  if (pins.size === 0) { return shown; }
  const have = new Set(shown.map(c => c.id));
  const back = all.filter(c => pins.has(c.id) && !have.has(c.id));
  return back.length === 0 ? shown : [...shown, ...back];
}

/**
 * The pins after pinning or unpinning `names` together: when every one is already
 * pinned they all come off, otherwise they all go on — so a mixed selection pins
 * the rest instead of flipping each one.
 */
export function togglePins(pins: ReadonlySet<string>, names: readonly string[]): Set<string> {
  const next = new Set(pins);
  if (names.length > 0 && names.every(n => pins.has(n))) { for (const n of names) { next.delete(n); } }
  else { for (const n of names) { next.add(n); } }
  return next;
}
