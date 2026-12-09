// Declaration scope — where a custom property is declared, and what kind of
// place that is.
//
// Three kinds, because two were not enough (VAR-171): a `min-width` breakpoint
// is not a theme, and calling it one makes every message about it wrong.
//
//   base        — the un-themed, unconditional value: `:root` & co.
//   theme       — applies when a theme is active: `[data-theme="dark"]`,
//                 `prefers-color-scheme`, `forced-colors`.
//   conditional — applies only in some circumstances: breakpoints, container
//                 queries, `@supports`, print, state and context selectors.
//                 A partial override, live part of the time.
//
// Pure: takes duck-typed PostCSS nodes, so it is importable by tests and by
// the extension host alike.

import { BASE_SELECTOR_RE, classifyScope, isDefaultLightGroup, selectorTheme } from './themeInference';

/**
 * Media/container features that switch a theme rather than a circumstance.
 * `forced-colors` is a theme in every sense that matters here: the whole
 * palette is replaced.
 */
const THEME_FEATURE_RE = /\b(prefers-color-scheme|forced-colors|inverted-colors)\b/;

export type ScopeKind = 'base' | 'theme' | 'conditional';

/**
 * Canonical spelling of a scope fragment.
 *
 * The parser reads selectors from PostCSS, which preserves the author's line
 * breaks (`:root,\nhtml`); the writer rebuilds them from raw text, which
 * collapses them. A value edit passes the parser's scope to the writer, so the
 * two must spell it identically or the edit matches nothing and silently does
 * nothing. Both sides run every fragment through here.
 */
export function normalizeScope(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Name of the theme a scope belongs to, or undefined when it is not a theme.
 *
 * The name is what the author wrote — `[data-theme="dark"]` is `dark`,
 * `.theme-brand` is `brand` — so it lines up with the build names JSON mode
 * already uses in `TokenEntry.theme` (VAR-168). Whether that theme is a light
 * or a dark scheme is `classifyScope`'s answer in `./themeInference`.
 */
export function themeOf(parts: { selectors: string[]; atRules: string[] }): string | undefined {
  return classifyScope(parts)?.id;
}

/** Minimal shape of a PostCSS container node — what scoping actually reads. */
export interface ScopeNode {
  type?:     string;
  selector?: string;
  name?:     string;
  params?:   string;
  parent?:   unknown;
}

export interface DeclScope {
  /** Enclosing at-rules and selectors, outermost first, e.g. `@media (prefers-color-scheme: dark) :root`. */
  key: string;
  /** What kind of place this is — see the module header. */
  kind: ScopeKind;
  /**
   * The `@layer` this declaration belongs to, if any (innermost wins, since a
   * nested layer is the one that owns the declaration). Layers change who wins
   * without changing source order, so the cascade cannot be read off file
   * order alone — see `layerOrder` in importGraph.
   */
  layer?: string;
  /** Convenience: `kind === 'base'`. */
  isBase: boolean;
  /** Theme this scope belongs to when `kind === 'theme'`, e.g. `dark`, `brand`. */
  theme?: string;
  /**
   * The `@media` conditions the declaration sits inside, outermost first, as the
   * author wrote them — `(min-width: 768px)`. Media that switches a theme
   * (`prefers-color-scheme`) is a theme, not listed here. These are what the
   * sidebar's Variants menu offers as breakpoints (VAR-202).
   */
  media?: string[];
}

/**
 * Work out a declaration's scope by walking up its ancestors.
 *
 * Classification, in order of precedence:
 *  - any theme-ish at-rule or selector anywhere in the chain → `theme`
 *  - any other at-rule, or a selector that is not a base selector → `conditional`
 *  - otherwise → `base`
 *
 * `@layer` is neither: it orders the cascade, it does not narrow when a
 * declaration applies, so a `:root` inside `@layer tokens` is still base.
 */
export function declScope(decl: { parent?: unknown }): DeclScope {
  const parts: string[] = [];
  const selectors: string[] = [];
  const atRules:   string[] = [];
  const media:     string[] = [];
  let themed      = false;
  let conditional = false;
  let selector    = '';
  let layer: string | undefined;

  for (let node = decl.parent as ScopeNode | undefined; node; node = node.parent as ScopeNode | undefined) {
    if (node.type === 'rule') {
      const sel = normalizeScope(node.selector ?? '');
      parts.unshift(sel);
      selectors.unshift(sel);
      if (!selector) { selector = sel; }   // innermost rule wins
    } else if (node.type === 'atrule') {
      const name   = node.name ?? '';
      const params = normalizeScope(node.params ?? '');
      parts.unshift(`@${name}${params ? ' ' + params : ''}`);
      if (name !== 'layer') { atRules.unshift(`@${name} ${params}`); }

      if (name === 'layer') {
        // Innermost layer owns the declaration; the loop walks outwards, so
        // only record the first one seen.
        if (layer === undefined && params) { layer = params; }
      } else if (THEME_FEATURE_RE.test(params)) {
        themed = true;
      } else {
        conditional = true;
        if (name === 'media' && params) { media.unshift(params); }
      }
    }
  }

  // A rule is a theme when some selector names one — `:root, [data-theme="light"]`
  // excepted, which is the default scheme written twice and stays base.
  if (selectors.some(sel => !isDefaultLightGroup(sel) && selectorTheme(sel))) { themed = true; }

  // A selector that is not a base selector narrows when the value applies
  // (`:hover`, `[dir="rtl"]`, a component class) — unless it is a theme
  // selector, which is recorded above.
  const baseSelector = selector !== ''
    && (selector.split(',').every(s => BASE_SELECTOR_RE.test(s.trim())) || isDefaultLightGroup(selector));
  if (!baseSelector && !themed) { conditional = true; }

  const kind: ScopeKind = themed ? 'theme' : conditional ? 'conditional' : 'base';
  const theme = kind === 'theme' ? themeOf({ selectors, atRules }) : undefined;

  return {
    key: parts.join(' '), kind, isBase: kind === 'base',
    ...(layer ? { layer } : {}),
    ...(theme ? { theme } : {}),
    ...(media.length > 0 ? { media } : {}),
  };
}
