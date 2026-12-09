// The map a name is resolved through: a reference's colour, a value's type, a name that
// is already taken. Pure, so the rules are tested without the canvas.

import type { CollectionEntry, TokenEntry } from '../types';

interface Declared { tokens: readonly TokenEntry[]; collections: readonly CollectionEntry[] }

/**
 * Every token by name, as the canvas should read it.
 *
 * What is on the canvas comes first: the tokens and sets as the selected variant
 * declares them, so a name resolves to the value on its card. A themed card repeats
 * its members' names with the themed values and only fills gaps, or a name would
 * resolve to its dark value for every lookup.
 *
 * Then what the canvas is not showing. A variant only holds the tokens it
 * declares, and a reference to one it leaves out is still a reference: in CSS a
 * dark scope inherits `:root`, so that token has its base value there. Without
 * this, picking Dark left every reference to a plain token — a `bottombar-bg` of
 * `var(--shade-neutral-900)` — with nothing to resolve to, and its swatch empty.
 */
export function buildTokenLookup(view: Declared, graph: Declared): Map<string, TokenEntry> {
  const map = new Map<string, TokenEntry>(view.tokens.map(t => [t.name, t]));
  for (const c of view.collections) {
    if (!c.theme) { for (const t of c.tokens) { map.set(t.name, t); } }
  }
  const fill = (entries: Iterable<TokenEntry>) => { for (const t of entries) { if (!map.has(t.name)) { map.set(t.name, t); } } };
  for (const c of view.collections) { if (c.theme) { fill(c.tokens); } }

  fill(graph.tokens);
  for (const c of graph.collections) { if (!c.theme) { fill(c.tokens); } }
  for (const c of graph.collections) { if (c.theme) { fill(c.tokens); } }
  return map;
}
