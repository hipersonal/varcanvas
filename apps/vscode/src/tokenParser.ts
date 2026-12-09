// Pure token parsing functions — no vscode or fs dependencies; importable by tests.

import { categoryFromCss, isCompositeType } from './lib/dtcgType';
import { inferCssThemes, schemeOfName, selectorTheme, type ThemeInfo } from './lib/themeInference';
import type { ConverterView } from './lib/converters';
import type { ColumnRecord } from './lib/columns';
import type { ImportEdge } from './lib/importGraph';

const VAR_REF_RE = /var\(\s*(--[\w-]+)/g;

// ── Shared types ───────────────────────────────────────────────────────────

export interface TokenEntry {
  name: string;
  rawValue: string;
  refs: string[];
  file: string;
  /** 1-based line of the declaration in {@link file}, so the editor can jump to it. */
  line?: number;
  /**
   * Position among the custom-property declarations of {@link file}, read from
   * the file (VAR-191). Never stored: the file is the record of this order.
   */
  declIndex?: number;
  /**
   * Position of {@link file} in the load order (`TokenGraph.fileOrder`). Filled
   * in once the graph's file order is final — see `withSourcePositions`.
   */
  fileIndex?: number;
  level: number;
  type?: 'color' | 'text' | 'spacing';
  /**
   * Which themed build this declaration belongs to ('light', 'dark', …).
   * A CSS custom property is declared once per theme with a different value, so
   * the name alone does not identify a token — see {@link tokenKey}. Undefined
   * for CSS-sourced graphs, which have no theme concept.
   */
  theme?: string;
  /**
   * Scope of the declaration this row stands for: enclosing at-rules plus the
   * selector, e.g. `:root` or `@media (prefers-color-scheme: dark) :root`.
   * CSS mode only. Write-back permutes within one selector, never across two.
   */
  selector?: string;
  /**
   * What kind of place {@link selector} is: `base` (unconditional), `theme`
   * (a theme is active) or `conditional` (a breakpoint, query or state — live
   * only part of the time). CSS mode only. See `src/lib/cssScope.ts`.
   */
  scopeKind?: 'base' | 'theme' | 'conditional';
  /** The `@layer` this declaration sits in, if any. Layers outrank source order. */
  layer?: string;
  /** The `@media` conditions this declaration sits in (breakpoints). CSS mode only; see `DeclScope.media`. */
  media?: string[];
  /**
   * The token's other declarations — themed overrides, or the same property
   * re-declared in another file. The row itself reports the base declaration;
   * these are kept so nothing is lost while they have no rows of their own
   * (VAR-166). Empty/undefined for a token declared exactly once.
   */
  otherDecls?: Array<{
    selector: string;
    file: string;
    /** 1-based line of this declaration in {@link file}. */
    line?: number;
    rawValue: string;
    scopeKind: 'base' | 'theme' | 'conditional';
    /** Theme this declaration belongs to, when its scope names one (VAR-168). */
    theme?: string;
    layer?: string;
    media?: string[];
  }>;
  /** DTCG path in the source JSON, e.g. ["font","h1","line-height"]. JSON mode only. */
  jsonPath?: string[];
  /** Workspace-relative JSON file declaring this token. JSON mode only. */
  jsonFile?: string;
  /**
   * The token's DTCG `$type` — the model (VAR-130). Read verbatim from the
   * file in JSON mode, inferred from the value in CSS mode. {@link type} is
   * the display category derived from this.
   */
  dtcgType?: string;
  /** False for composite values (shadow/typography objects) shown but not editable. */
  editable?: boolean;
  /**
   * Composite fields its CSS value has no room for — a typography token's
   * letterSpacing, which the `font` shorthand can't hold (VAR-159). JSON only.
   */
  compositeFields?: Record<string, string>;
}

/**
 * Identity of a token declaration.
 *
 * Keying a map on the CSS name alone silently loses every themed override — the
 * light and dark declarations of `--surface-app` are two different rows that
 * happen to compile to the same custom property.
 */
export function tokenKey(token: Pick<TokenEntry, 'name' | 'theme'>): string {
  return token.theme ? `${token.theme}::${token.name}` : token.name;
}

export interface CollectionEntry {
  /** Prefix for the base card, `prefix@theme` for a themed one (VAR-168). */
  id: string;
  /** Shared across every scope's card — the set's identity, and what a rename acts on. */
  prefix: string;
  label: string;
  tokens: TokenEntry[];
  type: 'color' | 'text' | 'spacing' | 'unknown';
  level: number;
  file: string;
  /**
   * VAR-168: the scope this card's values come from — `:root`,
   * `[data-theme="dark"]`. One card per (set, scope), so a themed override of
   * a ramp reads as its own set rather than being merged into the base one.
   */
  scope?: string;
  /** Theme name when {@link scope} names one, e.g. `dark`. */
  theme?: string;
  /**
   * Scope shown on the card. Only set when the set HAS more than one scope —
   * a project with no themed overrides keeps its cards exactly as they were.
   */
  scopeLabel?: string;
}

/** A manually curated token group from DTCG $extensions metadata (TOK-10). */
export interface TflowCollection {
  id:        string;
  members:   string[];   // token CSS names in display order
  collapsed: boolean;
}

export interface TokenGraph {
  tokens:           TokenEntry[];
  files:            string[];
  collections:      CollectionEntry[];        // auto-detected prefix groups
  tiers:            Record<string, string>;   // depth-band labels e.g. {"0":"Primitive"}
  tflowCollections: TflowCollection[];        // manually curated groups from DTCG metadata
  /** TOK-35: per-token tier overrides from DTCG $extensions. Panel overrides take precedence. */
  tierOverrides?:   Record<string, number>;
  /** Themed builds present in this graph, in config order. Empty for CSS sources. */
  themes?:          string[];
  /** Theme whose tokens the canvas shows; the rest ride along so switching is instant. */
  activeTheme?:     string;
  /**
   * What each theme in {@link themes} is: a light or dark scheme (or neither),
   * which one is the default, and the evidence for saying so. Same shape for
   * CSS and JSON sources. See `src/lib/themeInference.ts`.
   */
  themeInfo?:       ThemeInfo[];
  /** The theme that applies with no selector — CSS's `:root`, JSON's base build. */
  defaultTheme?:    string;
  /** Where this graph was read from — drives which write-back engine edits accept. */
  sourceMode?:      'css' | 'json' | 'scratch';
  /** Non-fatal problems worth surfacing (bad globs, transform mismatches). */
  diagnostics?:     string[];
  /** VAR-75: the user's include/exclude correction on file auto-detection. */
  fileScope?:       { excluded: string[]; extra: string[] };
  /**
   * VAR-172: cascade order of {@link files} — earliest first, so a later file
   * wins. `files` is sorted by this, and `fileOrderMethod` says how much to
   * trust it: a derived import graph is fact, `unknown` is a guess.
   */
  /**
   * A fingerprint of what each file says, by workspace-relative path (VAR-170): sent back
   * with a drop so the host can tell the canvas was drawn from a file that has since changed.
   */
  fileRevs?:        Record<string, string>;
  fileOrder?:       string[];
  fileOrderMethod?: 'import-graph' | 'sd-config' | 'html' | 'user' | 'unknown';
  /** `@layer` precedence, weakest first. Layers outrank file order. */
  layerOrder?:      string[];
  /** VAR-172: the `@import`s between workspace files — which file pulls in which. CSS mode only. */
  imports?:         ImportEdge[];
  /** VAR-166: tracked converters between two sets, judged against the files as they are now. */
  converters?:      ConverterView[];
  /** VAR-194: the columns the user has shaped, from the sidecar. */
  columns?:         ColumnRecord[];
}

// ── Ref extraction ─────────────────────────────────────────────────────────

export function extractRefs(value: string): string[] {
  const refs: string[] = [];
  let m: RegExpExecArray | null;
  VAR_REF_RE.lastIndex = 0;
  while ((m = VAR_REF_RE.exec(value)) !== null) {
    refs.push(m[1]);
  }
  return refs;
}

// ── Depth resolution ───────────────────────────────────────────────────────
//
// DFS with memoisation and cycle detection.
// visiting: tokens currently on the call stack (cleared after each DFS branch).
// memo:     cache of already-resolved levels (shared across all calls).
// Cycles: when a token is encountered while it is on the stack, return 0 so
// the branch terminates without hanging.

export function resolveLevel(
  name: string,
  allTokens: Map<string, TokenEntry>,
  visiting: Set<string>,
  memo: Map<string, number>,
): number {
  if (memo.has(name)) return memo.get(name)!;
  if (visiting.has(name)) return 0;  // cycle — treat as primitive
  const token = allTokens.get(name);
  if (!token || token.refs.length === 0) { memo.set(name, 0); return 0; }
  visiting.add(name);
  const level = Math.max(...token.refs.map(r => resolveLevel(r, allTokens, visiting, memo))) + 1;
  visiting.delete(name);
  memo.set(name, level);
  return level;
}

// Convenience: compute and assign levels for every token in the map in-place.
export function computeLevels(tokenMap: Map<string, TokenEntry>): void {
  const visiting = new Set<string>();
  const memo     = new Map<string, number>();
  for (const entry of tokenMap.values()) {
    entry.level = resolveLevel(entry.name, tokenMap, visiting, memo);
  }
}

// ── Type resolution (follows refs to the primitive) ────────────────────────
//
// inferTokenType() only ever sees one token's own name + value, so a token
// that's just `var(--something)` — the common case for semantic/component
// tokens bound to a primitive — carries no value signal at all and falls
// back to guessing from its own name. That fallback is wrong more often
// than not: semantic names are full of words ("surface", "primary", "brand",
// "border"...) that read as colour-ish even when the primitive they point to
// is spacing or text. The fix is to walk the reference chain down to the
// primitive and inherit ITS type — mirrors resolveLevel's cycle-safe DFS.

/** Resolve a token's true display type by following refs down to the primitive. */
export function resolveType(
  name: string,
  allTokens: Map<string, TokenEntry>,
  visiting: Set<string> = new Set(),
): 'color' | 'text' | 'spacing' | undefined {
  const token = allTokens.get(name);
  if (!token) return undefined;
  if (token.refs.length === 0 || visiting.has(name)) return token.type;  // primitive, or cycle — stop here
  visiting.add(name);
  const resolved = resolveType(token.refs[0], allTokens, visiting);
  visiting.delete(name);
  return resolved ?? token.type;  // dangling/unresolved ref — keep the name-based guess
}

/**
 * Every theme named by a declaration in this graph, in first-seen order
 * (VAR-168). CSS mode discovers these from declaration scopes; JSON mode gets
 * them from the Style Dictionary builds, so both modes report the same shape.
 * Base (un-themed) declarations are not a theme and are not listed.
 */
export function collectThemes(tokenMap: Map<string, TokenEntry>): string[] {
  const themes: string[] = [];
  const add = (t?: string) => { if (t && !themes.includes(t)) { themes.push(t); } };
  for (const entry of tokenMap.values()) {
    add(entry.theme);
    for (const d of entry.otherDecls ?? []) { add(d.theme); }
  }
  return themes;
}

/**
 * The themes of a CSS-sourced graph, judged (VAR-166 groundwork).
 *
 * `collectThemes` lists only themed scopes, so a typical project reported
 * `['dark']` and never said what the other scheme was. This adds the default —
 * the `:root` scope — as a theme of its own, and says which scheme every theme
 * is and why. Base rows keep `theme` undefined (their identity, and the
 * sidecar's keys, depend on it): the default is a label on the graph, not a
 * value on the tokens.
 */
export function describeCssThemes(tokenMap: Map<string, TokenEntry>): {
  themes: string[];
  themeInfo: ThemeInfo[];
  defaultTheme?: string;
} {
  const names = collectThemes(tokenMap);
  const scopes = new Map<string, Set<string>>();
  let hasBase = false;
  const note = (theme: string | undefined, scope: string | undefined, kind: string | undefined) => {
    if (kind === 'base') { hasBase = true; }
    if (!theme || !scope) { return; }
    if (!scopes.has(theme)) { scopes.set(theme, new Set()); }
    scopes.get(theme)!.add(scope);
  };
  for (const entry of tokenMap.values()) {
    note(entry.theme, entry.selector, entry.scopeKind);
    for (const d of entry.otherDecls ?? []) { note(d.theme, d.selector, d.scopeKind); }
  }
  const { themeInfo, defaultTheme } = inferCssThemes(
    names.map(id => ({
      id,
      scheme: schemeOfName(id),
      evidence: [...(scopes.get(id) ?? [])].map(sel => `declared in ${sel}`),
      // Switched by a theme attribute somewhere: `html[data-theme='sepia']` is a scheme.
      ...([...(scopes.get(id) ?? [])].some(sel => selectorTheme(sel)?.attribute) ? { viaAttribute: true as const } : {}),
    })),
    hasBase,
  );
  return { themes: defaultTheme ? [defaultTheme, ...names] : names, themeInfo, ...(defaultTheme ? { defaultTheme } : {}) };
}

/** Resolve a token's DTCG `$type` by following refs down to the primitive. */
export function resolveDtcgType(
  name: string,
  allTokens: Map<string, TokenEntry>,
  visiting: Set<string> = new Set(),
): string | undefined {
  const token = allTokens.get(name);
  if (!token) return undefined;
  // A composite is typed by its own value, not by what it references: a
  // shadow whose colour is var(--shadow-color) is still a shadow (VAR-160).
  // An alias TO a composite still resolves through to it.
  if (token.refs.length === 0 || visiting.has(name) || isCompositeType(token.dtcgType)) return token.dtcgType;
  visiting.add(name);
  const resolved = resolveDtcgType(token.refs[0], allTokens, visiting);
  visiting.delete(name);
  return resolved ?? token.dtcgType;
}

/**
 * Assign every ref-holding token's type from what it ultimately resolves to.
 *
 * Both types travel together (VAR-130): an alias has no value evidence of its
 * own, so `--surface-app: var(--shade-neutral-25)` is a colour in the DTCG
 * sense and a colour on the card, and neither may be derived without the
 * other or they drift apart.
 */
export function computeTypes(tokenMap: Map<string, TokenEntry>): void {
  for (const entry of tokenMap.values()) {
    if (entry.refs.length > 0) {
      entry.type     = resolveType(entry.name, tokenMap) ?? entry.type;
      entry.dtcgType = resolveDtcgType(entry.name, tokenMap) ?? entry.dtcgType;
    }
  }
}

// ── Type inference ─────────────────────────────────────────────────────────

/**
 * Display category for a token (VAR-130 slice 0).
 *
 * Thin wrapper over `categoryFromCss`, kept as the name the rest of the
 * codebase already calls. The inference itself lives in `lib/dtcgType.ts`
 * beside the DTCG type it is derived from, so the two cannot drift.
 */
export function inferTokenType(name: string, value: string): 'color' | 'text' | 'spacing' | undefined {
  return categoryFromCss(name, value);
}

// ── Collection detection ───────────────────────────────────────────────────
//
// A collection is ≥ 3 tokens that share a common prefix and whose final
// segment is a recognised scale step: numeric (1–4 digits), t-shirt size, OR
// a typography attribute (family/size/weight/line-height/style) — the latter
// groups font tokens like --font-h1-family/-size/-weight/-line-height into
// one "h1" set, the same way --shade-neutral-50/100/200 groups into a ramp.

export const COLLECTION_STEP_RE =
  /^(--(?:[\w]+-)*[\w]+?)-(\d{1,4}|xxxs|xxs|xs|sm|md|lg|xl|xxl|xxxl|family|size|weight|line-height|style)$/;

/** Short stable hash of a scope key, for telling apart cards that share a theme name. */
export function scopeHash(scope: string): string {
  let h = 5381;
  for (let i = 0; i < scope.length; i++) { h = ((h * 33) ^ scope.charCodeAt(i)) >>> 0; }
  return h.toString(36).slice(0, 5);
}

export function detectCollections(tokenMap: Map<string, TokenEntry>): CollectionEntry[] {
  const prefixMap = new Map<string, TokenEntry[]>();

  for (const token of tokenMap.values()) {
    const match = token.name.match(COLLECTION_STEP_RE);
    if (!match) { continue; }
    const prefix = match[1];
    if (!prefixMap.has(prefix)) { prefixMap.set(prefix, []); }
    prefixMap.get(prefix)!.push(token);
  }

  const collections: CollectionEntry[] = [];

  for (const [prefix, members] of prefixMap.entries()) {
    if (members.length < 3) { continue; }

    members.sort((a, b) => {
      const stepA = a.name.replace(prefix + '-', '');
      const stepB = b.name.replace(prefix + '-', '');
      return stepA.localeCompare(stepB, undefined, { numeric: true });
    });

    const representative = members[0];
    const rawType = representative.type;
    const collType: CollectionEntry['type'] =
      rawType === 'color' || rawType === 'text' || rawType === 'spacing'
        ? rawType
        : 'unknown';

    // ── Themed variants (VAR-168) ────────────────────────────────────────
    // A member's themed declarations were stashed by the parser rather than
    // overwriting the base row. Group them by scope: each scope that
    // overrides any member becomes a card of its own, carrying that scope's
    // values. A partial override (a theme restyling three of eleven steps)
    // yields a three-row card — hiding it would recreate exactly the silent
    // divergence this work exists to end.
    const byScope = new Map<string, { theme?: string; tokens: TokenEntry[] }>();
    for (const member of members) {
      for (const decl of member.otherDecls ?? []) {
        if (decl.scopeKind !== 'theme') { continue; }
        const bucket = byScope.get(decl.selector) ?? { theme: decl.theme, tokens: [] };
        bucket.tokens.push({
          ...member,
          rawValue:   decl.rawValue,
          refs:       extractRefs(decl.rawValue),
          file:       decl.file,
          line:       decl.line,
          selector:   decl.selector,
          theme:      decl.theme,
          scopeKind:  'theme',
          media:      decl.media,
          otherDecls: undefined,
        });
        byScope.set(decl.selector, bucket);
      }
    }

    // The label only appears once a set actually has more than one scope.
    const multiScope = byScope.size > 0;

    collections.push({
      id:     prefix,
      prefix,
      label:  prefix.replace(/^--/, ''),
      tokens: members,
      type:   collType,
      level:  representative.level,
      file:   representative.file,
      ...(representative.selector ? { scope: representative.selector } : {}),
      ...(representative.theme    ? { theme: representative.theme }    : {}),
      ...(multiScope && representative.selector ? { scopeLabel: representative.selector } : {}),
    });

    // Two scopes can carry the same theme name — `[data-theme="dark"]` and
    // `@media (prefers-color-scheme: dark) :root` are both "dark". Their cards
    // must not share an id, or one silently replaces the other downstream.
    // The id only grows a suffix when it would collide, so ids stay stable
    // for every project that never hit this.
    const idCount = new Map<string, number>();
    for (const [scope, { theme }] of byScope) {
      const id = `${prefix}@${theme ?? scope}`;
      idCount.set(id, (idCount.get(id) ?? 0) + 1);
    }

    for (const [scope, { theme, tokens }] of byScope) {
      const plainId = `${prefix}@${theme ?? scope}`;
      collections.push({
        id:     (idCount.get(plainId) ?? 0) > 1 ? `${plainId}#${scopeHash(scope)}` : plainId,
        prefix,
        label:  prefix.replace(/^--/, ''),
        tokens,
        type:   collType,
        level:  representative.level,
        file:   tokens[0].file,
        scope,
        ...(theme ? { theme } : {}),
        scopeLabel: scope,
      });
    }
  }

  return collections;
}

/**
 * Tag one theme's collections so they read as that theme's cards (VAR-168).
 *
 * JSON mode resolves each theme separately, so its per-theme cards come from
 * separate `detectCollections` passes rather than from `otherDecls` the way
 * CSS mode's do. This puts the two on the same footing: the base theme keeps
 * the bare prefix as its id, every other theme carries the theme in its id,
 * and the scope label only appears once there is more than one theme to tell
 * apart.
 */
export function tagThemeCollections(
  collections: CollectionEntry[],
  theme: string,
  opts: { isBase: boolean; multiTheme: boolean },
): CollectionEntry[] {
  return collections.map(coll => ({
    ...coll,
    id:    opts.isBase ? coll.prefix : `${coll.prefix}@${theme}`,
    theme,
    ...(opts.multiTheme ? { scope: theme, scopeLabel: theme } : {}),
  }));
}

// ── New-token defaults ───────────────────────────────────────────────────────

/**
 * Initial raw value for a freshly created token.
 *
 * Spike2/L12: a drag-to-create gesture already knows exactly which token to
 * reference — trust it over the level-below heuristic. `sourceRef` must name
 * a token that actually exists in the graph (checked against both top-level
 * tokens and collection members) or it's ignored, same as any other untrusted
 * input arriving via postMessage.
 */
export function resolveNewTokenValue(
  // Only what it reads, so the webview can ask too without its own copy of the types lining up exactly.
  graph: {
    tokens:      ReadonlyArray<Pick<TokenEntry, 'name' | 'level' | 'type'>>;
    collections: ReadonlyArray<{ tokens: ReadonlyArray<Pick<TokenEntry, 'name'>> }>;
  },
  level: number | undefined,
  sourceRef?: string,
): string {
  if (sourceRef) {
    const known = graph.tokens.some(t => t.name === sourceRef)
      || graph.collections.some(c => c.tokens.some(t => t.name === sourceRef));
    if (known) { return `var(${sourceRef})`; }
  }

  // Semantic/component levels reference an existing primitive instead of a
  // literal, so the new node lands in the requested column of the graph.
  if (level && level > 0) {
    const target = graph.tokens.find(t => t.level === level - 1 && t.type === 'color')
                ?? graph.tokens.find(t => t.level === level - 1);
    if (target) { return `var(${target.name})`; }
  }

  return '#cccccc';
}
