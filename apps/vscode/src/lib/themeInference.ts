// Theme inference — which scheme a theme is, and which one is the default.
//
// A theme used to be a bare name read off the author's own selector or build
// (`[data-theme="dark"]` → "dark"). Nothing said whether that name was a light
// or a dark scheme, which scope was the default, or why we believed any of it,
// so every feature that needs "the dark counterpart of this set" would have had
// to string-match names. This module is the one place that decides.
//
// Heuristics only, by decision: no manual override is stored. Every verdict
// carries its evidence and a confidence, so the UI can be honest about a guess.
//
// Pure: no vscode, no fs. Shared by the CSS reader (cssScope) and JSON mode
// (Style Dictionary builds).

export type ThemeScheme = 'light' | 'dark' | 'other';

/**
 * How much to trust a verdict.
 *  declared — the project's own selector or media query says it
 *  inferred — read off a name (a build called `dark`)
 *  weak     — a default guess (the first build, no evidence either way)
 */
export type ThemeConfidence = 'declared' | 'inferred' | 'weak';

export interface ThemeInfo {
  id:         string;
  scheme:     ThemeScheme;
  /** Applies with no selector or query: the scheme a visitor gets by default. */
  isDefault:  boolean;
  confidence: ThemeConfidence;
  evidence:   string[];
  /**
   * The project switches to it with a theme attribute (`html[data-theme="sepia"]`),
   * which is the document's own theme switch whatever the theme is called: a
   * scheme in the Variants menu even when its name says nothing about light or
   * dark. A theme named by a class (`.theme-acme`) may be a brand instead.
   */
  viaAttribute?: true;
}

/** What one declaration scope says about its theme. */
export interface ScopeClass {
  id:       string;
  scheme:   ThemeScheme;
  evidence: string[];
  /** Named by a theme attribute — see {@link ThemeInfo.viaAttribute}. */
  attribute?: true;
}

/** Selectors that carry a theme-neutral value: the base a themed block overrides. */
export const BASE_SELECTOR_RE = /^(:root|html|:where\(:root\)|\*)$/;

// ── Names ────────────────────────────────────────────────────────────────────

const DARK_WORDS  = new Set(['dark', 'night', 'noir', 'midnight']);
const LIGHT_WORDS = new Set(['light', 'day']);

/**
 * The scheme a theme name implies. Words are matched whole, so `dark-hc` is
 * dark while `darkroom` and `highcontrast` are not guessed at.
 */
export function schemeOfName(name: string): ThemeScheme {
  const words = name.toLowerCase().split(/[-_\s.]+/).filter(Boolean);
  if (words.some(w => DARK_WORDS.has(w)))  { return 'dark'; }
  if (words.some(w => LIGHT_WORDS.has(w))) { return 'light'; }
  return 'other';
}

// ── Selectors ────────────────────────────────────────────────────────────────

/**
 * A selector with its `:not(...)` clauses removed. `:root:not([data-theme="light"])`
 * means "not the light theme" — the attribute inside names a theme the rule is
 * *not* for, so reading it would label a dark block "light".
 */
export function stripNegations(selector: string): string {
  let out = '';
  for (let i = 0; i < selector.length; i++) {
    if (selector.startsWith(':not(', i)) {
      let depth = 0;
      let j = i + 4;
      for (; j < selector.length; j++) {
        if (selector[j] === '(') { depth++; }
        else if (selector[j] === ')' && --depth === 0) { break; }
      }
      i = j;
      continue;
    }
    out += selector[i];
  }
  return out;
}

const ATTR_RE  = /\[data-(?:theme|mode|color-scheme|color-mode|bs-theme)[~^|$*]?=\s*["']?([\w-]+)["']?\s*\]/;
const CLASS_RE = /\.theme-([\w-]+)/;
// `.dark` / `.is-dark` / `.dark-theme`, but NOT `.dark-mode` or `.light-bg`:
// the lookahead refuses a trailing `-word`, which `\b` would have allowed.
const SCHEME_CLASS_RE = /\.(?:is-)?(dark|light)(?:-theme)?(?![\w-])/;

/** The theme one selector names, ignoring anything it excludes with `:not()`. */
export function selectorTheme(selector: string): ScopeClass | undefined {
  const sel  = stripNegations(selector);
  const attr = ATTR_RE.exec(sel);
  if (attr) { return { id: attr[1], scheme: schemeOfName(attr[1]), evidence: [`selector ${attr[0]}`], attribute: true }; }
  const cls = CLASS_RE.exec(sel);
  if (cls)  { return { id: cls[1], scheme: schemeOfName(cls[1]), evidence: [`selector ${cls[0]}`] }; }
  const scheme = SCHEME_CLASS_RE.exec(sel);
  if (scheme) { return { id: scheme[1], scheme: scheme[1] as ThemeScheme, evidence: [`selector ${scheme[0]}`] }; }
  return undefined;
}

/**
 * `:root, [data-theme="light"]` is the default scheme written twice — once for
 * the browser's default and once for an explicit light switch. It is the base,
 * not a theme. A group that also names a dark theme is not (`:root, [data-theme="dark"]`).
 */
export function isDefaultLightGroup(selector: string): boolean {
  const parts = selector.split(',').map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) { return false; }
  let hasBase = false;
  for (const part of parts) {
    if (BASE_SELECTOR_RE.test(part)) { hasBase = true; continue; }
    const theme = selectorTheme(part);
    if (!theme || theme.scheme !== 'light') { return false; }
  }
  return hasBase;
}

// ── At-rules ─────────────────────────────────────────────────────────────────

const PREFERS_RE = /(not\s+)?(?:only\s+)?\(\s*prefers-color-scheme\s*:\s*([\w-]+)\s*\)/;

/** The theme a media query names, honouring `not`. */
export function mediaTheme(atRule: string): ScopeClass | undefined {
  const prefers = PREFERS_RE.exec(atRule);
  if (prefers) {
    const negated = !!prefers[1];
    const value   = prefers[2];
    let id: string = value;
    let scheme: ThemeScheme = value === 'dark' || value === 'light' ? value : 'other';
    // `not (prefers-color-scheme: dark)` is the light scheme, and vice versa.
    if (negated && scheme !== 'other') {
      scheme = scheme === 'dark' ? 'light' : 'dark';
      id     = scheme;
    }
    const evidence = [`@media ${negated ? 'not ' : ''}(prefers-color-scheme: ${value})`];
    // Combined with a width/height query the theme still applies, but only
    // there — say so rather than quietly dropping the condition.
    const rest = atRule.replace(/^@\w+\s*/, '').replace(PREFERS_RE, '')
      .replace(/^\s*and\s+|\s+and\s*$/g, '').trim();
    if (rest) { evidence.push(`only where ${rest}`); }
    return { id, scheme, evidence };
  }
  if (/forced-colors\s*:\s*active/.test(atRule))      { return { id: 'forced-colors',   scheme: 'other', evidence: ['@media (forced-colors: active)'] }; }
  if (/inverted-colors\s*:\s*inverted/.test(atRule))  { return { id: 'inverted-colors', scheme: 'other', evidence: ['@media (inverted-colors: inverted)'] }; }
  return undefined;
}

// ── A declaration scope ──────────────────────────────────────────────────────

/**
 * The theme a declaration's scope belongs to, or undefined when it is not one.
 * Selectors are read first (the author's own naming), then media queries.
 */
export function classifyScope(parts: { selectors: string[]; atRules: string[] }): ScopeClass | undefined {
  for (const sel of parts.selectors) {
    const hit = selectorTheme(sel);
    if (hit) { return hit; }
  }
  for (const at of parts.atRules) {
    const hit = mediaTheme(at);
    if (hit) { return hit; }
  }
  return undefined;
}

// ── Whole-project inference ──────────────────────────────────────────────────

export interface BuildLike {
  id:           string;
  selector?:    string;
  destination?: string;
}

/**
 * Judge every Style Dictionary build as a theme. Evidence, strongest first:
 * the build's own selector, its name, its destination file, then config order.
 * The build that writes `:root` — or failing that the first one — is the default.
 */
export function inferJsonThemes(builds: BuildLike[]): ThemeInfo[] {
  const infos: ThemeInfo[] = builds.map(build => {
    const evidence: string[] = [];
    let scheme: ThemeScheme = 'other';
    let confidence: ThemeConfidence = 'weak';
    let viaAttribute = false;

    const sel = build.selector?.trim();
    const bySelector = sel && !BASE_SELECTOR_RE.test(sel) && !isDefaultLightGroup(sel)
      ? selectorTheme(sel) : undefined;
    if (bySelector) {
      scheme = bySelector.scheme; confidence = 'declared'; evidence.push(...bySelector.evidence);
      viaAttribute = !!bySelector.attribute;
    }
    if (scheme === 'other') {
      const byName = schemeOfName(build.id);
      if (byName !== 'other') { scheme = byName; confidence = 'inferred'; evidence.push(`build name "${build.id}"`); }
    }
    if (scheme === 'other' && build.destination) {
      const file = build.destination.split('/').pop()?.replace(/\.[^.]+$/, '') ?? '';
      const byFile = schemeOfName(file);
      if (byFile !== 'other') { scheme = byFile; confidence = 'inferred'; evidence.push(`destination ${build.destination}`); }
    }
    return { id: build.id, scheme, isDefault: false, confidence, evidence, ...(viaAttribute ? { viaAttribute: true as const } : {}) };
  });

  if (infos.length === 0) { return infos; }

  // The default: the build that writes the base selector, else the first.
  let defaultIndex = builds.findIndex(b => {
    const sel = b.selector?.trim();
    return !!sel && (BASE_SELECTOR_RE.test(sel) || isDefaultLightGroup(sel));
  });
  const viaSelector = defaultIndex >= 0;
  if (defaultIndex < 0) { defaultIndex = 0; }

  const def = infos[defaultIndex];
  def.isDefault = true;
  def.evidence.push(viaSelector ? `writes the base selector ${builds[defaultIndex].selector}` : 'first build in the config');
  if (def.scheme === 'other') {
    // A default with nothing to go on is assumed light — the browser default —
    // unless another build already claims it.
    const taken = infos.some((o, i) => i !== defaultIndex && o.scheme === 'light');
    if (!taken) { def.scheme = 'light'; def.evidence.push('assumed: the default scheme'); }
    def.confidence = 'weak';
  } else if (!viaSelector && def.confidence === 'declared') {
    def.confidence = 'inferred';
  }
  return infos;
}

/**
 * Describe the themes of a CSS project.
 *
 * `names` are the themes its scopes declare, first-seen order (the base is not
 * one of them). The default is whatever `:root` provides: the opposite of the
 * one scheme the themes cover, light when that is unclear. It is labelled
 * `light`/`dark` after its scheme, or `default` when a theme already uses the
 * name.
 */
export function inferCssThemes(
  themes: Array<{ id: string; scheme: ThemeScheme; evidence: string[]; viaAttribute?: true }>,
  hasBase: boolean,
): { themeInfo: ThemeInfo[]; defaultTheme?: string } {
  if (themes.length === 0 || !hasBase) {
    return {
      themeInfo: themes.map(t => ({
        id: t.id, scheme: t.scheme, isDefault: false, confidence: 'declared', evidence: t.evidence,
        ...(t.viaAttribute ? { viaAttribute: true as const } : {}),
      })),
    };
  }
  const schemes = new Set(themes.map(t => t.scheme).filter(s => s !== 'other'));
  const defaultScheme: ThemeScheme =
    schemes.size === 1 && schemes.has('light') ? 'dark' : 'light';
  const id = themes.some(t => t.id === defaultScheme) ? 'default' : defaultScheme;
  const base: ThemeInfo = {
    id, scheme: defaultScheme, isDefault: true,
    confidence: schemes.size === 1 ? 'inferred' : 'weak',
    evidence: [schemes.size === 1
      ? `the base scope, opposite of the ${[...schemes][0]} theme`
      : 'the base scope, assumed light'],
  };
  return {
    themeInfo: [base, ...themes.map(t => ({
      id: t.id, scheme: t.scheme, isDefault: false, confidence: 'declared' as const, evidence: t.evidence,
      ...(t.viaAttribute ? { viaAttribute: true as const } : {}),
    }))],
    defaultTheme: id,
  };
}
