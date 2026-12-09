// Font composite (VAR-130 Phase 3, VAR-159) — the CSS `font` shorthand as a
// DTCG typography token.
//
// Fields (decision 2026-09-27, VAR-130): DTCG typography's five —
// fontFamily, fontSize, fontWeight, lineHeight, letterSpacing — plus
// fontStyle. The CSS shorthand holds style, weight, size, line-height and
// family; letter-spacing has no place in it, so it only exists in JSON.
// DTCG has no style field, so JSON keeps style in $extensions.
//
// Every field is kept as the CSS text it was written as (a literal or a
// `var()`), so parse → format gives back what the author wrote.
//
// Pure: shared by the host (JSON write-back) and the webview (display,
// editing, autocomplete) by path until VAR-118.

import { refOf, splitTopLevel } from './shadow';

export interface FontValue {
  fontStyle?:  string;
  fontWeight?: string;
  fontSize:    string;
  lineHeight?: string;
  fontFamily:  string;
  /** font-variant / font-stretch keywords, kept verbatim (`small-caps`, `condensed`). */
  extras:      string[];
  /** Whether the author wrote `16px / 1.5` rather than `16px/1.5`. */
  slashSpaced?: boolean;
}

/** Card row order; also the DTCG field names. letterSpacing is JSON-only. */
export const FONT_FIELDS = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'fontStyle', 'letterSpacing'] as const;
export type FontField = typeof FONT_FIELDS[number];

export const FONT_FIELD_LABELS: Record<FontField, string> = {
  fontFamily:    'font-family',
  fontSize:      'font-size',
  fontWeight:    'font-weight',
  lineHeight:    'line-height',
  fontStyle:     'font-style',
  letterSpacing: 'letter-spacing',
};

// ── Keywords ────────────────────────────────────────────────────────────────

/** DTCG 2025.10 named font weights. */
export const DTCG_FONT_WEIGHTS: Record<string, number> = {
  thin: 100, hairline: 100,
  'extra-light': 200, 'ultra-light': 200,
  light: 300,
  normal: 400, regular: 400, book: 400,
  medium: 500,
  'semi-bold': 600, 'demi-bold': 600,
  bold: 700,
  'extra-bold': 800, 'ultra-bold': 800,
  black: 900, heavy: 900,
  'extra-black': 950, 'ultra-black': 950,
};

/** Relative or global — not a design value, refused (decision 2026-09-27). */
export const REFUSED_WEIGHT_KEYWORDS = ['bolder', 'lighter', 'inherit', 'initial', 'unset', 'revert', 'revert-layer'];

export const FONT_STYLE_KEYWORDS = ['normal', 'italic', 'oblique'];
export const GENERIC_FAMILIES = [
  'sans-serif', 'serif', 'monospace', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace',
  'ui-rounded', 'cursive', 'fantasy', 'math', 'emoji',
];
const SIZE_KEYWORDS = ['xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large', 'smaller', 'larger'];
const VARIANT_STRETCH = [
  'small-caps', 'ultra-condensed', 'extra-condensed', 'condensed', 'semi-condensed',
  'semi-expanded', 'expanded', 'extra-expanded', 'ultra-expanded',
];

const LENGTH_RE = /^-?(\d+\.?\d*|\.\d+)([a-z]+|%)?$/i;
const CALC_RE   = /^(calc|min|max|clamp)\(/i;
const isVar     = (t: string) => refOf(t) !== undefined;
const isSize    = (t: string) => (LENGTH_RE.test(t) && !/^\d+$/.test(t)) || CALC_RE.test(t) || SIZE_KEYWORDS.includes(t.toLowerCase());
const isWeightLiteral = (t: string) => /^\d+$/.test(t) && +t >= 1 && +t <= 1000 || ['bold', 'bolder', 'lighter'].includes(t.toLowerCase());

// ── Weight validation ───────────────────────────────────────────────────────

export type WeightCheck = { ok: true; value: string } | { ok: false; reason: string };

/**
 * Check a font weight and normalise DTCG names to numbers: `semi-bold` is a
 * DTCG name but not CSS, so it is written as 600. `bold` and `normal` are
 * valid in both and stay as typed. A `var()` passes untouched.
 */
export function checkFontWeight(value: string): WeightCheck {
  const v = value.trim();
  const lower = v.toLowerCase();
  if (isVar(v)) { return { ok: true, value: v }; }
  if (REFUSED_WEIGHT_KEYWORDS.includes(lower)) {
    return { ok: false, reason: `"${v}" is relative to the parent element, not a weight. Use 1–1000 or a name like bold.` };
  }
  if (/^\d+(\.\d+)?$/.test(v)) {
    const n = Number(v);
    return n >= 1 && n <= 1000 ? { ok: true, value: v } : { ok: false, reason: 'A font weight is a number from 1 to 1000.' };
  }
  if (lower === 'bold' || lower === 'normal') { return { ok: true, value: lower }; }
  if (lower in DTCG_FONT_WEIGHTS) { return { ok: true, value: String(DTCG_FONT_WEIGHTS[lower]) }; }
  return { ok: false, reason: `"${v}" is not a font weight. Use 1–1000 or a name like semi-bold.` };
}

// ── Parse / format ──────────────────────────────────────────────────────────

/** Whitespace-split at the top level, with `/` always its own token. */
function tokenize(value: string): string[] {
  const out: string[] = [];
  for (const part of splitTopLevel(value, 'space')) {
    if (part.startsWith('var(') || part.includes('(')) {
      // A slash inside parentheses (calc) is not the size/line-height slash.
      const m = /^([^/]*\))\/(.+)$/.exec(part);
      if (m) { out.push(m[1], '/', m[2]); } else { out.push(part); }
      continue;
    }
    const pieces = part.split('/');
    pieces.forEach((p, i) => {
      if (p) { out.push(p); }
      if (i < pieces.length - 1) { out.push('/'); }
    });
  }
  return out;
}

/**
 * Parse a CSS `font` shorthand: `[style] [variant] [weight] [stretch] size[/line-height] family`.
 * Null when the value isn't one (a pure alias, a single word, a global keyword…).
 */
export function parseFont(value: string): FontValue | null {
  const trimmed = value.trim();
  if (!trimmed || isVar(trimmed)) { return null; }
  const tokens = tokenize(trimmed);

  let sizeIdx: number;
  let lineHeight: string | undefined;
  let familyStart: number;
  const slash = tokens.indexOf('/');
  if (slash !== -1) {
    if (slash === 0 || slash + 2 >= tokens.length) { return null; }   // needs size, line-height and a family
    sizeIdx = slash - 1;
    lineHeight = tokens[slash + 1];
    familyStart = slash + 2;
  } else {
    // The size is the last length before the family. With nothing but var()s
    // it has to be positional: `var(--size) var(--family)`.
    sizeIdx = -1;
    for (let i = 0; i < tokens.length - 1; i++) { if (isSize(tokens[i])) { sizeIdx = i; } }
    if (sizeIdx === -1 && tokens.length >= 2 && tokens.every(isVar)) { sizeIdx = tokens.length - 2; }
    if (sizeIdx === -1) { return null; }
    familyStart = sizeIdx + 1;
  }

  const fontSize = tokens[sizeIdx];
  const fontFamily = tokens.slice(familyStart).join(' ');
  if (!fontSize || !fontFamily || !(isSize(fontSize) || isVar(fontSize))) { return null; }
  if (LENGTH_RE.test(fontFamily)) { return null; }
  if (lineHeight !== undefined && !(LENGTH_RE.test(lineHeight) || isVar(lineHeight) || CALC_RE.test(lineHeight) || lineHeight === 'normal')) {
    return null;
  }

  const font: FontValue = { fontSize, fontFamily, extras: [] };
  if (lineHeight !== undefined) {
    font.lineHeight = lineHeight;
    font.slashSpaced = / \/ /.test(trimmed);
  }

  const prefix = tokens.slice(0, sizeIdx);
  for (let i = 0; i < prefix.length; i++) {
    const t = prefix[i];
    const lower = t.toLowerCase();
    const ref = refOf(t);
    if (lower === 'italic' || lower === 'oblique') {
      font.fontStyle = t;
      if (lower === 'oblique' && /deg$/i.test(prefix[i + 1] ?? '')) { font.fontStyle += ` ${prefix[++i]}`; }
    } else if (isWeightLiteral(t)) {
      font.fontWeight = t;
    } else if (lower === 'normal') {
      if (font.fontStyle === undefined) { font.fontStyle = t; } else { font.fontWeight = t; }
    } else if (VARIANT_STRETCH.includes(lower)) {
      font.extras.push(t);
    } else if (ref) {
      if (/style|italic|slant/i.test(ref) && font.fontStyle === undefined) { font.fontStyle = t; }
      else if (font.fontWeight === undefined) { font.fontWeight = t; }
      else if (font.fontStyle === undefined) { font.fontStyle = t; }
      else { return null; }
    } else {
      return null;
    }
  }
  return font;
}

/** CSS `font` shorthand for a parsed value — the inverse of {@link parseFont}. */
export function formatFont(font: FontValue): string {
  const size = font.lineHeight !== undefined
    ? `${font.fontSize}${font.slashSpaced ? ' / ' : '/'}${font.lineHeight}`
    : font.fontSize;
  return [font.fontStyle, ...font.extras, font.fontWeight, size, font.fontFamily]
    .filter(s => s !== undefined && s !== '').join(' ');
}

/** A copy of `font` with one field replaced. An empty value drops an optional field. */
export function withFontField(font: FontValue, field: Exclude<FontField, 'letterSpacing'>, value: string): FontValue {
  const v = value.trim();
  if ((field === 'fontSize' || field === 'fontFamily') && !v) { return font; }
  return { ...font, [field]: v === '' ? undefined : v };
}

// ── DTCG ────────────────────────────────────────────────────────────────────

/**
 * The DTCG typography `$value` (without style — that goes in $extensions).
 * Named weights become numbers; a unitless line-height becomes a number.
 * Fields the source left out are left out rather than invented.
 */
export function fontToDtcg(
  font: FontValue,
  alias: (cssName: string) => string | undefined,
  letterSpacing?: string,
): Record<string, unknown> {
  const param = (v: string) => { const ref = refOf(v); return ref ? alias(ref) ?? v : v; };
  const out: Record<string, unknown> = {
    fontFamily: param(font.fontFamily),
    fontSize:   param(font.fontSize),
  };
  if (font.fontWeight !== undefined) {
    const w = font.fontWeight.toLowerCase();
    out.fontWeight = /^\d+$/.test(w) ? Number(w) : w in DTCG_FONT_WEIGHTS ? DTCG_FONT_WEIGHTS[w] : param(font.fontWeight);
  }
  if (font.lineHeight !== undefined && font.lineHeight !== 'normal') {
    out.lineHeight = /^\d+(\.\d+)?$/.test(font.lineHeight) ? Number(font.lineHeight) : param(font.lineHeight);
  }
  if (letterSpacing !== undefined && letterSpacing !== '') { out.letterSpacing = param(letterSpacing); }
  return out;
}
