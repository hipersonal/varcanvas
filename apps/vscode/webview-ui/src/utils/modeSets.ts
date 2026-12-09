// modeSets — a token's variants drawn as one card with a member each, the way a
// set draws its steps, instead of a card each: its light and dark values, its
// brand themes, its breakpoint overrides (@media), or any mix of them.
//
// A filter in the Variants menu does not take a member out: the members it leaves
// out stay in the card, disabled, so the set still shows every value the token has.
// With grouping off, the filter works as before and the left-out cards go.

import type { ModeSet, ModeSetMember, TokenEntry } from '../types';
import { declMatches, mediaVariantId, themeVariantId, type Variant } from '../../../src/lib/variants';
import { compositeOf } from './composites';
import { ownDecl, variantCardId, variantChipsOf, variantKeyOf, variantRow } from './variantView';
import { variantChip } from './variantCopy';

type Decl = NonNullable<TokenEntry['otherDecls']>[number];

/** The token as a set of its variants, or undefined when it has only one. `selected` is the Variants menu's selection. */
export function modeSetOf(
  t: TokenEntry, variants: readonly Variant[], selected: ReadonlySet<string>, defaultTheme?: string,
): ModeSet | undefined {
  if (!t.otherDecls?.length || compositeOf(t)) { return undefined; }

  const own = ownDecl(t);
  const byKey = new Map<string, Decl>();
  for (const d of [own, ...t.otherDecls]) {
    // A plain re-declaration has the key of the variant it re-declares, so only the first is kept.
    const key = variantKeyOf(d, defaultTheme);
    if (!byKey.has(key)) { byKey.set(key, d); }
  }
  if (byKey.size < 2) { return undefined; }

  // Grouped by theme (the default first, then as the Variants menu lists them),
  // and within a theme every width first, then each breakpoint narrowest first.
  const indexOf = (id: string) => { const i = variants.findIndex(v => v.id === id); return i < 0 ? variants.length : i; };
  const themeRank = (d: Decl) => {
    const theme = d.theme ?? defaultTheme;
    return !d.theme || theme === defaultTheme ? -1 : indexOf(themeVariantId(theme!));
  };
  const mediaRank = (d: Decl) => (d.media?.length ? indexOf(mediaVariantId(d.media[0])) : -1);
  const sorted = [...byKey].sort(([, a], [, b]) => themeRank(a) - themeRank(b) || mediaRank(a) - mediaRank(b));

  // Each member says which variant it is. A theme every member shares tells them
  // nothing apart, so it is left out — `--gap` and its `≥ 768px` override read as
  // "Default" and "≥ 768px", not "Light" and "Light ≥ 768px".
  const chips = sorted.map(([, d]) => variantChipsOf(d, variants, defaultTheme));
  const oneTheme = chips.every(c => c[0] === chips[0][0]);
  const labelsOf = (c: string[]) => {
    const shown = oneTheme ? c.slice(1) : c;
    return shown.length > 0 ? shown : [variantChip.base];
  };

  const members: ModeSetMember[] = sorted.map(([key, d], i) => ({
    key,
    handleId: variantCardId(t.name, key),
    labels:   labelsOf(chips[i]),
    token:    d === own ? { ...t, otherDecls: undefined, variantKey: key } : variantRow(t, d, key),
    // A token kept for its base value (see projectTokens) has that row in effect, not left out.
    disabled: selected.size > 0 && !declMatches(d, selected, defaultTheme) && !(d === own && t.inheritedIn),
  }));
  return { members, ownHandleId: variantCardId(t.name, variantKeyOf(own, defaultTheme)) };
}

/**
 * The tokens with every set of variants marked. A grouped token also carries its
 * other variants as `variants`, so its lines are worked out as they are for split
 * cards (see buildEdges) and then attached to the members (see attachToModeSets).
 * A variant the filter leaves out has no lines: it is not what the canvas shows.
 */
export function withModeSets(
  tokens: TokenEntry[], variants: readonly Variant[], selected: ReadonlySet<string>, defaultTheme?: string,
): TokenEntry[] {
  return tokens.map(t => {
    const set = modeSetOf(t, variants, selected, defaultTheme);
    if (!set) { return t; }
    const others = set.members.filter(m => m.handleId !== set.ownHandleId && !m.disabled).map(m => m.token);
    return { ...t, modeSet: set, variants: others.length > 0 ? others : undefined };
  });
}

interface EdgeEnds { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }

/**
 * A folded set card draws its rows' connectors at one spot, so a dotted line from its
 * dark row would be drawn over the solid one from its light row to the same card and
 * hide it. Of the lines that meet at one spot at both ends, the inherited ones are
 * dropped while a solid one is left; with none solid, one dotted line is kept.
 */
export function mergeFoldedModeSetLines<E extends EdgeEnds & { data?: { inherited?: boolean } }>(
  edges: E[], tokens: readonly TokenEntry[], expanded: ReadonlySet<string>,
): E[] {
  const folded = new Set(tokens.filter(t => t.modeSet && !expanded.has(t.name)).map(t => t.name));
  if (folded.size === 0) { return edges; }
  const spot = (node: string, handle: string | null | undefined) => (folded.has(node) ? node : `${node}[${handle ?? ''}]`);
  const keyOf = (e: E) => `${spot(e.source, e.sourceHandle)}→${spot(e.target, e.targetHandle)}`;
  const solid = new Set(edges.filter(e => !e.data?.inherited).map(keyOf));
  const kept = new Set<string>();
  return edges.filter(e => {
    if (!e.data?.inherited) { return true; }
    const key = keyOf(e);
    if (solid.has(key) || kept.has(key)) { return false; }
    kept.add(key);
    return true;
  });
}

/**
 * Lines worked out for split cards, moved onto the set cards: a line to one of a
 * token's variants ends at that member's row, and a line to the token itself at
 * the member its row stands for.
 */
export function attachToModeSets<E extends EdgeEnds>(edges: E[], tokens: readonly TokenEntry[]): E[] {
  const ownerOf = new Map<string, string>();   // member handle id → token name
  const ownOf   = new Map<string, string>();   // token name → handle id of its own member
  for (const t of tokens) {
    if (!t.modeSet) { continue; }
    ownOf.set(t.name, t.modeSet.ownHandleId);
    for (const m of t.modeSet.members) { ownerOf.set(m.handleId, t.name); }
  }
  if (ownOf.size === 0) { return edges; }
  const end = (node: string, handle: string | null | undefined, plain: 'source' | 'target') => {
    const owner = ownerOf.get(node);
    if (owner) { return { node: owner, handle: node }; }
    if (ownOf.has(node) && (handle === plain || handle == null)) { return { node, handle: ownOf.get(node)! }; }
    return { node, handle: handle ?? undefined };
  };
  return edges.map(e => {
    const s = end(e.source, e.sourceHandle, 'source');
    const t = end(e.target, e.targetHandle, 'target');
    if (s.node === e.source && s.handle === e.sourceHandle && t.node === e.target && t.handle === e.targetHandle) { return e; }
    return { ...e, source: s.node, sourceHandle: s.handle, target: t.node, targetHandle: t.handle };
  });
}
