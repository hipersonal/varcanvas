// variantView — what the canvas shows when it is filtered to a variant (VAR-202).
//
// A CSS token is one row standing for its base declaration, with the rest in
// `otherDecls`. Filtering to a variant swaps each row for the declaration made in
// that variant — its value, file and scope — and drops the rows with none, so the
// card shows what that variant says and an edit lands on that declaration.
//
// Set cards are not re-projected the same way: a set already has one card per
// theme scope, so a theme selects cards. Only a breakpoint reaches into a card,
// keeping the members that are overridden there.
//
// With nothing selected every function returns its input untouched.

import type { CollectionEntry, TokenEntry } from '../types';
import { declMatches, mediaLabel, mediaVariantId, themeVariantId, type Variant, type VariantDecl } from '../../../src/lib/variants';
import { extractRefs } from './tokenMeta';
import { compositeOf } from './composites';
import { variantChip } from './variantCopy';

type Decl = NonNullable<TokenEntry['otherDecls']>[number];

/** The declaration a row itself stands for. */
export function ownDecl(t: TokenEntry): Decl {
  return {
    selector:  t.selector ?? '',
    file:      t.file,
    rawValue:  t.rawValue,
    scopeKind: t.scopeKind ?? 'base',
    ...(t.theme ? { theme: t.theme } : {}),
    ...(t.layer ? { layer: t.layer } : {}),
    ...(t.media ? { media: t.media } : {}),
  };
}

const isTheme = (id: string): boolean => id.startsWith('theme:');
const only = (selected: ReadonlySet<string>, keep: (id: string) => boolean): Set<string> =>
  new Set([...selected].filter(keep));

/** The token as the declaration that matches the selection, or undefined when none does. */
export function projectToken(
  t: TokenEntry, selected: ReadonlySet<string>, defaultTheme?: string,
): TokenEntry | undefined {
  if (selected.size === 0) { return t; }
  const own = ownDecl(t);
  if (declMatches(own, selected, defaultTheme)) { return t; }
  const others = t.otherDecls ?? [];
  const chosen = others.find(d => declMatches(d, selected, defaultTheme));
  return chosen ? asDecl(t, chosen) : undefined;
}

/** The token as one of its other declarations, with its own declaration among the others. */
function asDecl(t: TokenEntry, chosen: Decl): TokenEntry {
  const own = ownDecl(t);
  const others = t.otherDecls ?? [];
  return {
    ...t,
    rawValue:   chosen.rawValue,
    refs:       extractRefs(chosen.rawValue),
    file:       chosen.file,
    selector:   chosen.selector,
    scopeKind:  chosen.scopeKind,
    theme:      chosen.theme,
    layer:      chosen.layer,
    media:      chosen.media,
    otherDecls: [own, ...others.filter(d => d !== chosen)],
  };
}

/**
 * The tokens as the selected variants declare them. A token that declares nothing
 * in the selection is kept when its base declaration still applies there and it
 * reads, directly or down a chain, a token the selection overrides: under Dark, a
 * `:root` token that reads a dark-overridden one is part of what Dark changes. It
 * is marked `inheritedIn`. `collections` are the sets, whose members can be the
 * overridden tokens.
 */
export function projectTokens(
  tokens: TokenEntry[], selected: ReadonlySet<string>, defaultTheme?: string,
  collections: readonly CollectionEntry[] = [],
): TokenEntry[] {
  if (selected.size === 0) { return tokens; }

  // The tokens the selection overrides: a declaration of their own made in it, beyond the base.
  const changed = new Set<string>();
  const overrides = (t: TokenEntry) =>
    declsOf(t).some(d => isVariantDecl(d) && declMatches(d, selected, defaultTheme));
  for (const t of tokens) { if (overrides(t)) { changed.add(t.name); } }
  for (const c of collections) { for (const m of c.tokens) { if (overrides(m)) { changed.add(m.name); } } }

  const byName = new Map(tokens.map(t => [t.name, t]));
  const projected = new Map<string, TokenEntry | undefined>();
  const project = (t: TokenEntry) => {
    if (!projected.has(t.name)) { projected.set(t.name, projectToken(t, selected, defaultTheme)); }
    return projected.get(t.name);
  };
  // The declaration in effect under the selection that the selection doesn't declare itself.
  const inherited = (t: TokenEntry) => declsOf(t).find(d => baseAppliesIn(d, selected));

  const memo = new Map<string, boolean>();
  const depends = (name: string): boolean => {
    if (changed.has(name)) { return true; }
    const known = memo.get(name);
    if (known !== undefined) { return known; }
    memo.set(name, false); // a reference loop doesn't depend on anything through itself
    const t = byName.get(name);
    const d = t && (project(t) ? ownDecl(project(t)!) : inherited(t));
    const result = !!d && extractRefs(d.rawValue).some(depends);
    memo.set(name, result);
    return result;
  };

  return tokens.flatMap(t => {
    const p = project(t);
    if (p) { return [p]; }
    const decls = declsOf(t);
    const d = decls.find(x => baseAppliesIn(x, selected));
    if (!d || !extractRefs(d.rawValue).some(depends)) { return []; }
    const shown = d === decls[0] ? t : asDecl(t, d);
    return [{ ...shown, inheritedIn: true }];
  });
}

/**
 * Whether a declaration made outside every theme still applies under the
 * selection: no theme of its own, and no breakpoint the selection leaves out.
 * `:root { --x }` applies in Dark; `@media (min-width: 768px) { :root { --x } }`
 * applies in Dark only when that breakpoint is picked too.
 */
function baseAppliesIn(d: Decl, selected: ReadonlySet<string>): boolean {
  if (d.theme) { return false; }
  return (d.media ?? []).every(m => selected.has(mediaVariantId(m)));
}

/** Every declaration a token makes, its own first. */
export function declsOf(t: TokenEntry): Decl[] {
  return [ownDecl(t), ...(t.otherDecls ?? [])];
}

// ── Which declaration applies where ──────────────────────────────────────────
//
// A variant is a theme and a set of breakpoints. A declaration applies in it when
// it names no theme or that theme, and only breakpoints the variant is at. Of the
// declarations that apply, the most specific is the one in effect: a theme and a
// breakpoint over a theme alone, a theme over a breakpoint, and anything over the base.

/** One variant a token can be seen in. `key` is what {@link variantKeyOf} gives a declaration made there. */
export interface VariantContext { theme?: string; media: string[]; key: string }

const appliesIn = (d: Decl, ctx: VariantContext): boolean =>
  (!d.theme || d.theme === ctx.theme) && (d.media ?? []).every(m => ctx.media.includes(m));

const specificity = (d: Decl): number => (d.theme ? 2 : 0) + ((d.media?.length ?? 0) > 0 ? 1 : 0);

/** The declaration in effect in a variant, or undefined when none applies there. */
export function effectiveDecl(decls: readonly Decl[], ctx: VariantContext): Decl | undefined {
  let best: Decl | undefined;
  for (const d of decls) {
    if (appliesIn(d, ctx) && (!best || specificity(d) > specificity(best))) { best = d; }
  }
  return best;
}

/** Every variant the declarations can be told apart in: each theme they name at each set of breakpoints. */
export function contextsOf(decls: readonly Decl[], defaultTheme?: string): VariantContext[] {
  const themes = new Map<string, string | undefined>();
  const medias = new Map<string, string[]>();
  for (const d of decls) {
    const theme = d.theme ?? defaultTheme;
    themes.set(theme ?? '', theme);
    medias.set((d.media ?? []).join('&'), d.media ?? []);
  }
  const out: VariantContext[] = [];
  for (const theme of themes.values()) {
    for (const media of medias.values()) { out.push({ theme, media, key: variantKeyOf({ theme, media }, defaultTheme) }); }
  }
  return out;
}

/** What a set card stands for: its theme scope, or the base. */
function cardDecl(c: CollectionEntry): VariantDecl {
  const first = c.tokens[0];
  return {
    ...(c.theme ? { theme: c.theme } : {}),
    scopeKind: c.theme ? 'theme' : first?.scopeKind ?? 'base',
    ...(first?.media ? { media: first.media } : {}),
  };
}

export function projectCollections(
  collections: CollectionEntry[], selected: ReadonlySet<string>, defaultTheme?: string,
): CollectionEntry[] {
  if (selected.size === 0) { return collections; }
  const themeSel = only(selected, isTheme);
  const mediaSel = only(selected, id => !isTheme(id));

  return collections.flatMap(c => {
    // A theme picks the cards drawn for it; the base card is the default scheme's.
    if (themeSel.size > 0 && !declMatches(cardDecl(c), themeSel, defaultTheme)) { return []; }
    if (mediaSel.size === 0) { return [c]; }
    // A breakpoint keeps the members overridden at it. The theme was settled
    // above, so a member only has to match the breakpoint.
    const members = c.tokens.flatMap(t => {
      const p = projectToken(t, mediaSel, defaultTheme);
      return p ? [p] : [];
    });
    return members.length > 0 ? [{ ...c, tokens: members }] : [];
  });
}

/**
 * A JSON project's tokens with every theme shown at once (VAR-202, "All"). Each
 * build declares the same token names, and the canvas holds one row per name, so
 * the default theme's declaration stands for a name that has one — the same rule
 * a CSS project's base row follows — and a name only another theme declares keeps
 * that theme's. The other themes' declarations ride along as that row's
 * `otherDecls`, which is where {@link withVariantRows} finds the cards to draw
 * beside it. The sets are not affected: they already have a card per theme.
 */
export function onePerName(tokens: TokenEntry[], defaultTheme?: string): TokenEntry[] {
  const chosen = new Map<string, TokenEntry>();
  for (const t of tokens) {
    const seen = chosen.get(t.name);
    if (!seen || (t.theme === defaultTheme && seen.theme !== defaultTheme)) { chosen.set(t.name, t); }
  }
  // One pass to group the declarations by name: finding each name's others by filtering every
  // token again is quadratic, and a design file has thousands of them.
  const byName = new Map<string, TokenEntry[]>();
  for (const t of tokens) { (byName.get(t.name) ?? byName.set(t.name, []).get(t.name)!).push(t); }
  const out: TokenEntry[] = [];
  for (const t of tokens) {
    if (chosen.get(t.name) !== t) { continue; }
    const others = byName.get(t.name)!.filter(o => o !== t && o.theme !== undefined && o.theme !== t.theme);
    out.push(others.length === 0 ? t : {
      ...t,
      otherDecls: [...(t.otherDecls ?? []), ...others.map(o => ({
        // JSON declares by theme, not by selector; the name stands in for one so a value edit can find its declaration.
        selector: themeSelector(o.theme!), file: o.file, rawValue: o.rawValue, scopeKind: 'theme' as const, theme: o.theme,
      }))],
    });
  }
  return out;
}

/** The stand-in "selector" of a JSON theme's declaration, which has none. */
export const themeSelector = (theme: string): string => `theme:${theme}`;

// ── Variants side by side ────────────────────────────────────────────────────
//
// With a variant picked the canvas shows that variant. With none picked on an axis
// it shows them all at once: the token's own card, and under it one card for every
// other declaration it makes — its dark value beside its light one — each marked
// with a chip saying which it is.

/** A declaration made in a theme or at a breakpoint, as against a plain re-declaration of the base. */
const isVariantDecl = (d: { scopeKind?: string; theme?: string; media?: string[] }): boolean =>
  d.scopeKind !== 'base' || !!d.theme || (d.media?.length ?? 0) > 0;

/**
 * Which variant a declaration is: its theme (the default theme when it names none,
 * since the base is what that theme is) and its breakpoints. Two declarations with
 * the same key are the same variant, written twice.
 */
export function variantKeyOf(d: { theme?: string; media?: string[] }, defaultTheme?: string): string {
  return `${d.theme ?? defaultTheme ?? ''}|${(d.media ?? []).join('&')}`;
}

/** Id of the card drawn for one of a token's variants. The token's own card keeps the token's name. */
export const variantCardId = (name: string, key: string): string => `${name}@${key}`;

/**
 * The tokens with their other variants attached as `variants`, one card each.
 * `selected` narrows which variants are shown, exactly as it narrows the tokens:
 * with nothing selected every variant is. A composite is drawn per parameter and
 * is left alone.
 */
export function withVariantRows(
  tokens: TokenEntry[], selected: ReadonlySet<string>, defaultTheme?: string,
): TokenEntry[] {
  return tokens.map(t => {
    // A token drawn as a set has its variants as rows of its own card (utils/modeSets.ts).
    if (!t.otherDecls?.length || compositeOf(t) || t.modeSet) { return t; }
    const seen = new Set([variantKeyOf(t, defaultTheme)]);
    const extras: TokenEntry[] = [];
    for (const d of t.otherDecls) {
      if (!isVariantDecl(d)) { continue; }
      if (selected.size > 0 && !declMatches(d, selected, defaultTheme)) { continue; }
      const key = variantKeyOf(d, defaultTheme);
      if (seen.has(key)) { continue; }
      seen.add(key);
      extras.push(variantRow(t, d, key));
    }
    return extras.length > 0 ? { ...t, variants: extras } : t;
  });
}

/** One of a token's declarations as a row of its own: what a variant's card, or a set's member, shows and edits. */
export function variantRow(t: TokenEntry, d: Decl, key: string): TokenEntry {
  return {
    ...t,
    rawValue:   d.rawValue,
    refs:       extractRefs(d.rawValue),
    file:       d.file,
    selector:   d.selector,
    scopeKind:  d.scopeKind,
    theme:      d.theme,
    layer:      d.layer,
    media:      d.media,
    otherDecls: undefined,
    variants:   undefined,
    modeSet:   undefined,
    variantKey: key,
  };
}

/**
 * What a card says about the variant it shows: its mode or theme, and any
 * breakpoint. `labels` maps a variant id (`theme:dark`) to its name.
 */
export function variantChipsOf(
  d: { theme?: string; media?: string[] }, variants: readonly Variant[], defaultTheme?: string,
): string[] {
  const theme = d.theme ?? defaultTheme;
  const named = theme ? variants.find(v => v.id === themeVariantId(theme))?.label : undefined;
  return [
    named ?? (theme ? theme.replace(/[-_]+/g, ' ').replace(/^\w/, c => c.toUpperCase()) : variantChip.base),
    ...(d.media ?? []).map(mediaLabel),
  ];
}
