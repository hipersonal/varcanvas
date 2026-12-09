// VAR-130 slice 0: one type model.
//
// The project had two, and neither was DTCG:
//
//   TokenEntry.type   'color' | 'text' | 'spacing' — a CANVAS DISPLAY CATEGORY,
//                     driving swatches, Category sorting and the remap menu.
//   TokenEntry.dtcgType  the real `$type`, present only in JSON mode and used
//                     only when writing values back.
//
// Here the DTCG type becomes the model and the display category is derived
// from it. Both source modes populate `dtcgType`: JSON reads it from the file,
// CSS infers it from the value. The display category stays as a separate,
// derived field so nothing in the canvas has to change yet — widening the
// remap menu is a later slice.

import { checkFontWeight, parseFont } from './font';
import { parseShadow } from './shadow';

/** The standard `$type`s from the W3C DTCG spec. */
export const STANDARD_DTCG_TYPES = [
  'color', 'dimension', 'number', 'fontFamily', 'fontWeight', 'duration',
  'cubicBezier', 'strokeStyle', 'border', 'shadow', 'gradient', 'transition',
  'typography',
] as const;

export type StandardDtcgType = typeof STANDARD_DTCG_TYPES[number];

/**
 * `string` is ours, not DTCG's: the spec has no type for arbitrary text, but
 * Figma's String variable is exactly that and content tokens will need it.
 * It is NOT the bucket for values we have not modelled yet.
 */
export type DtcgType = StandardDtcgType | 'string';

/** Types whose value is an object or array rather than a scalar. */
export const COMPOSITE_DTCG_TYPES: readonly DtcgType[] =
  ['border', 'shadow', 'gradient', 'transition', 'typography'];

export function isCompositeType(type: string | undefined): boolean {
  return type !== undefined && (COMPOSITE_DTCG_TYPES as readonly string[]).includes(type);
}

/** Canvas display category — what the card looks like, not what the token is. */
export type DisplayCategory = 'color' | 'text' | 'spacing';

const COLOUR_VALUE_RE = /^#[0-9a-f]{3,8}$|^(rgba?|hsla?|color|oklch|oklab|lab|lch)\(/i;
const DIMENSION_RE    = /^-?[\d.]+(px|rem|em|ex|ch|vw|vh|vmin|vmax|pt|pc|%)$/;
const NUMBER_RE       = /^-?[\d.]+$/;
const DURATION_RE     = /^-?[\d.]+m?s$/;
const FONT_STACK_RE   = /\b(sans-serif|serif|monospace|cursive|fantasy|system-ui)\s*$/;
const SHADOW_NAME_RE  = /shadow|elevation|drop/i;
const WEIGHT_NAME_RE  = /weight/i;
const FAMILY_NAME_RE  = /family|typeface|font-face/i;
const FONT_NAME_RE    = /font|typography|text-style|type-style/i;
const QUOTED_RE       = /^(["'])[\s\S]*\1$/;

/**
 * Best-guess `$type` for a CSS value, or undefined when the value is none of
 * them — untyped, NOT `string` (decision 2026-09-27, VAR-130): String is for
 * text content, a quoted CSS string, and must not become the catch-all.
 *
 * Value evidence beats the name: editing `8px` to `#fff` re-types the token,
 * which is what a user editing in place expects. The name only decides where
 * the value alone is ambiguous — a bare number that is a font weight, or a
 * font stack that happens to be one word.
 */
export function inferDtcgType(name: string, value: string): DtcgType | undefined {
  const v = value.trim();

  if (COLOUR_VALUE_RE.test(v) || v === 'transparent' || v === 'currentColor') { return 'color'; }
  if (DIMENSION_RE.test(v))  { return 'dimension'; }
  if (DURATION_RE.test(v))   { return 'duration'; }
  if (NUMBER_RE.test(v))     { return WEIGHT_NAME_RE.test(name) ? 'fontWeight' : 'number'; }
  if (/^cubic-bezier\(/.test(v)) { return 'cubicBezier'; }
  // Parses as a box-shadow AND says so — a colour, `inset`, or a shadow-ish
  // name. Lengths alone (`0 2px 4px 8px`) read just as well as a padding
  // shorthand, so they don't make a shadow on their own.
  const layers = parseShadow(v);
  if (layers && (SHADOW_NAME_RE.test(name) || layers.some(l => l.inset || l.color !== undefined))) {
    return 'shadow';
  }
  // A `font` shorthand (VAR-159) — before the font-stack rule, which would
  // otherwise claim `16px Inter, sans-serif` by its generic family. Nothing
  // but references is only a font when the name says so.
  const font = parseFont(v);
  if (font && (FONT_NAME_RE.test(name) || font.lineHeight !== undefined || !/^var\(/.test(font.fontSize))) {
    return 'typography';
  }
  if (FONT_STACK_RE.test(v) || FAMILY_NAME_RE.test(name)) { return 'fontFamily'; }
  if (WEIGHT_NAME_RE.test(name) && checkFontWeight(v).ok) { return 'fontWeight'; }
  if (QUOTED_RE.test(v)) { return 'string'; }

  return undefined;
}

/**
 * The card treatment for a token.
 *
 * `text` has no single DTCG counterpart — a text token can be a `fontFamily`,
 * a `fontWeight` or a `dimension` (a font size) — so the name is consulted for
 * the types that could land in either category. This asymmetry is why the
 * display category cannot simply be replaced by the DTCG type.
 */
export function displayCategory(
  dtcgType: string | undefined,
  name = '',
): DisplayCategory | undefined {
  const n = name.toLowerCase();
  const textual = /font|text|typography|typeface|letter|line-height|leading|tracking|weight|family/.test(n);

  switch (dtcgType) {
    case 'color':
    case 'gradient':
      return 'color';
    case 'fontFamily':
    case 'fontWeight':
    case 'typography':
      return 'text';
    case 'dimension':
      return textual ? 'text' : 'spacing';
    case 'number':
      // A bare number is context-agnostic (VAR-130, 2026-09-22): `4` is not
      // spacing until something downstream says so. Only a textual name
      // (a weight, a line-height) pins it; otherwise the caller's name
      // fallback decides, and `--z-index-modal: 2` stays uncategorised.
      return textual ? 'text' : undefined;
    // Composites are deliberately absent: how a shadow or a border should be
    // drawn is slice 3's design question, and until it is answered the name
    // fallback gives the same answer it always did.
    default:
      return undefined;
  }
}

/**
 * Display category for a CSS declaration, falling back to name evidence when
 * the value says nothing useful — a `var()` reference or a composite carries
 * no type signal of its own, and refs are re-resolved later by `computeTypes`.
 */
export function categoryFromCss(name: string, value: string): DisplayCategory | undefined {
  const fromType = displayCategory(inferDtcgType(name, value), name);
  if (fromType) { return fromType; }

  const n = name.toLowerCase();
  if (/color|colour|bg|background|fill|shadow|border|surface|foreground|on-|palette|tint|shade|hue|primary|secondary|accent|brand|canvas|overlay/.test(n)) { return 'color'; }
  if (/font|text|typography|typeface|letter|line-height|weight|family/.test(n)) { return 'text'; }
  if (/spacing|space|gap|margin|padding|inset|indent|offset/.test(n)) { return 'spacing'; }
  return undefined;
}
