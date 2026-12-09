// Highlight Token Chain, in the plugin's terms: what stays at full strength while a card is
// isolated. The same idea as the VS Code app's (VAR-131): every variable that links, directly or
// through others, to the ones picked is in the chain; everything else is a ghost, drawn faint, or
// left out when the ghosts are hidden.

import type { TokenEntry } from '@varcanvas/ui/types';
import { variantCardId } from '@varcanvas/ui/utils/variantView';

/** The isolation: the cards it starts from, and whether what is outside the chain is hidden. */
export interface ChainFilter {
  /** Ids of the cards it starts from (a card, a mode's card or a set), as React Flow selected them. */
  seeds: ReadonlySet<string>;
  /** Hide the ghosts instead of drawing them faint. */
  hideGhosts: boolean;
  /** The isolation is locked (alt-i): a ghost can no longer be clicked to isolate something else. */
  locked?: boolean;
}

interface SetLike { id: string; tokens: readonly TokenEntry[] }

/**
 * The names in the chain of `seeds`, or undefined when the seeds stand for no variable (nothing
 * is isolated, and nothing is a ghost). Links count in both directions and in every mode.
 */
export function chainNames(
  tokens: readonly TokenEntry[], sets: readonly SetLike[], seeds: ReadonlySet<string>,
): Set<string> | undefined {
  if (seeds.size === 0) { return undefined; }
  const all = [...tokens, ...sets.flatMap(s => s.tokens)];

  // A seed is a card's id: a name, a mode's card (`name@mode`) or a set (its members).
  const idToNames = new Map<string, string[]>();
  for (const t of all) {
    idToNames.set(t.name, [t.name]);
    for (const v of t.variants ?? []) { if (v.variantKey) { idToNames.set(variantCardId(t.name, v.variantKey), [t.name]); } }
  }
  for (const s of sets) { idToNames.set(s.id, s.tokens.map(t => t.name)); }
  const start = [...seeds].flatMap(id => idToNames.get(id) ?? []);
  if (start.length === 0) { return undefined; }

  const adjacent = new Map<string, string[]>();
  const join = (a: string, b: string) => {
    (adjacent.get(a) ?? adjacent.set(a, []).get(a)!).push(b);
    (adjacent.get(b) ?? adjacent.set(b, []).get(b)!).push(a);
  };
  for (const t of all) { for (const ref of t.refs) { join(t.name, ref); } }

  const chain = new Set(start);
  const queue = [...start];
  while (queue.length > 0) {
    for (const next of adjacent.get(queue.pop()!) ?? []) {
      if (!chain.has(next)) { chain.add(next); queue.push(next); }
    }
  }
  return chain;
}
