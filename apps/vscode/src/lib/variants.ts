// Variants (VAR-202): the ways a project's tokens differ from one context to the
// next, offered as one filter menu in the sidebar.
//
// Three axes, because they answer different questions:
//   scheme — which palette: light, dark, high contrast
//   brand  — which identity: `.theme-acme`, `[data-brand="acme"]`
//   media  — which viewport: the `@media` breakpoints
//
// A scheme or a brand is a *theme* (`themeInfo` already judges each one); a
// breakpoint is an `@media` condition recorded on the declaration (`media`).
// A variant filters the canvas to the declarations made in it.
//
// Pure: no vscode, no fs. Shared by the extension host and the webview.

import type { ThemeInfo } from './themeInference';

export type VariantAxis = 'scheme' | 'brand' | 'media';

export interface Variant {
  /** `theme:<id>` or `media:<condition>` — stable, and what the sidecar stores. */
  id:    string;
  axis:  VariantAxis;
  label: string;
  /** The default scheme, which `:root` provides. */
  isDefault?: boolean;
}

/** What a declaration says about the variants it belongs to. */
export interface VariantDecl {
  theme?:     string;
  scopeKind?: string;
  media?:     string[];
}

export const AXIS_ORDER: readonly VariantAxis[] = ['scheme', 'brand', 'media'];

export const themeVariantId = (theme: string): string => `theme:${theme}`;
export const mediaVariantId = (condition: string): string => `media:${condition}`;

/** The axis a variant id sits on. Themes are looked up, because a theme is a scheme or a brand. */
export function axisOfVariantId(id: string, variants: readonly Variant[]): VariantAxis | undefined {
  return variants.find(v => v.id === id)?.axis;
}

// ── Themes ───────────────────────────────────────────────────────────────────

/** Accessibility modes read as themes (`forced-colors`): a scheme in every sense that matters. */
const SCHEME_LIKE_RE = /^(forced-colors|inverted-colors)$|contrast/i;

/**
 * Whether a theme is a colour scheme (light, dark, high contrast, or anything the
 * project switches with a `data-theme`-style attribute) rather than a brand.
 */
export function isSchemeTheme(info: Pick<ThemeInfo, 'id' | 'scheme' | 'viaAttribute'>): boolean {
  return info.scheme !== 'other' || SCHEME_LIKE_RE.test(info.id) || !!info.viaAttribute;
}

const words = (s: string): string =>
  s.replace(/[-_]+/g, ' ').replace(/^\w/, c => c.toUpperCase());

// ── Media ────────────────────────────────────────────────────────────────────

const PX_PER_EM = 16;

/** A length in px, for ordering: `768px` → 768, `48em` → 768. Undefined when it is not one. */
function lengthPx(text: string): number | undefined {
  const m = /^(-?[\d.]+)\s*(px|em|rem)$/.exec(text.trim());
  if (!m) { return undefined; }
  return m[2] === 'px' ? Number(m[1]) : Number(m[1]) * PX_PER_EM;
}

interface WidthRange { min?: string; max?: string }

/** The `min-width` / `max-width` of a query that is only about width, else undefined. */
function widthRange(condition: string): WidthRange | undefined {
  const rest = condition.replace(/\(\s*(min|max)-width\s*:\s*([^)]+?)\s*\)/g, '').replace(/\b(and|screen|all|only)\b/g, '').trim();
  if (rest) { return undefined; }
  const range: WidthRange = {};
  for (const m of condition.matchAll(/\(\s*(min|max)-width\s*:\s*([^)]+?)\s*\)/g)) {
    range[m[1] as 'min' | 'max'] = m[2];
  }
  return range.min || range.max ? range : undefined;
}

/** A readable name for a media condition: `(min-width: 768px)` → `≥ 768px`. */
export function mediaLabel(condition: string): string {
  const range = widthRange(condition);
  if (range) {
    if (range.min && range.max) { return `${range.min}–${range.max}`; }
    if (range.min) { return `≥ ${range.min}`; }
    if (range.max) { return `≤ ${range.max}`; }
  }
  return condition.replace(/^\s*(screen|all)\s+and\s+/i, '').trim();
}

/** Where a condition sorts: by its smallest width, widthless queries last. */
function mediaOrder(condition: string): number {
  const range = widthRange(condition);
  const px = range ? lengthPx(range.min ?? range.max ?? '') : undefined;
  return px ?? Number.POSITIVE_INFINITY;
}

// ── Declarations ─────────────────────────────────────────────────────────────

/** Every media condition a declaration sits in. */
const mediaOf = (decl: VariantDecl): string[] => decl.media ?? [];

/**
 * Whether a declaration belongs to a variant. A theme variant matches the
 * declarations made in that theme, and — for the default scheme — the base
 * declarations (and their breakpoint overrides), since `:root` is what that
 * scheme is.
 */
export function declInVariant(decl: VariantDecl, id: string, defaultTheme?: string): boolean {
  if (id.startsWith('theme:')) {
    const theme = id.slice('theme:'.length);
    if (decl.theme === theme) { return true; }
    // The default scheme is what `:root` says — at every breakpoint too, so a
    // breakpoint override with no theme of its own is that scheme's.
    return theme === defaultTheme && !decl.theme && (decl.scopeKind === 'base' || mediaOf(decl).length > 0);
  }
  if (id.startsWith('media:')) { return mediaOf(decl).includes(id.slice('media:'.length)); }
  return false;
}

/** A declaration is in the selection when it is in every selected variant (one per axis at most). */
export function declMatches(decl: VariantDecl, selected: ReadonlySet<string>, defaultTheme?: string): boolean {
  for (const id of selected) { if (!declInVariant(decl, id, defaultTheme)) { return false; } }
  return true;
}

// ── The list ─────────────────────────────────────────────────────────────────

export interface VariantSource {
  themeInfo?:    ThemeInfo[];
  defaultTheme?: string;
  /** Every declaration in the graph, for the media conditions among them. */
  decls:         Iterable<VariantDecl>;
}

/**
 * The variants a project offers, grouped scheme → brand → media. Themes come
 * from the judged `themeInfo`; breakpoints from the declarations themselves,
 * narrowest first.
 */
export function buildVariants({ themeInfo = [], defaultTheme, decls }: VariantSource): Variant[] {
  const out: Variant[] = [];
  for (const info of themeInfo) {
    out.push({
      id:    themeVariantId(info.id),
      axis:  isSchemeTheme(info) ? 'scheme' : 'brand',
      label: words(info.id),
      ...(info.id === defaultTheme || info.isDefault ? { isDefault: true } : {}),
    });
  }

  const conditions: string[] = [];
  for (const decl of decls) {
    for (const c of mediaOf(decl)) { if (!conditions.includes(c)) { conditions.push(c); } }
  }
  conditions.sort((a, b) => mediaOrder(a) - mediaOrder(b));
  for (const c of conditions) { out.push({ id: mediaVariantId(c), axis: 'media', label: mediaLabel(c) }); }

  return AXIS_ORDER.flatMap(axis => out.filter(v => v.axis === axis));
}

/**
 * The selection after clicking `id`: one variant per axis. Clicking another one
 * on the same axis replaces it; clicking the selected one clears the axis.
 */
export function nextVariantSelection(
  prev: ReadonlySet<string>, id: string, variants: readonly Variant[],
): Set<string> {
  const axis = axisOfVariantId(id, variants);
  const next = new Set([...prev].filter(p => axisOfVariantId(p, variants) !== axis));
  if (!prev.has(id)) { next.add(id); }
  return next;
}

/** The selection with ids this project no longer offers dropped — a saved choice can outlive its variant. */
export function pruneSelection(selected: ReadonlySet<string>, variants: readonly Variant[]): Set<string> {
  const known = new Set(variants.map(v => v.id));
  return new Set([...selected].filter(id => known.has(id)));
}
