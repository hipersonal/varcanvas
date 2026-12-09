// What a Figma variable's value reads as on the canvas.

import { isAlias, isColor, type SnapColor, type SnapValue, type SnapVariable } from './variableSnapshot';

const to8 = (x: number) => Math.min(255, Math.max(0, Math.round(x * 255)));
const hex2 = (n: number) => n.toString(16).padStart(2, '0');

/** `#rrggbb`, or `#rrggbbaa` when not fully opaque. Channels are 0 to 1 in Figma. */
export function rgbaToHex(c: SnapColor): string {
  const base = `#${hex2(to8(c.r))}${hex2(to8(c.g))}${hex2(to8(c.b))}`;
  const a = c.a ?? 1;
  return a < 1 ? base + hex2(to8(a)) : base;
}

/** No float noise: 0.30000000000000004 reads as 0.3. */
export const tidy = (n: number): string => String(+n.toFixed(4));

// ── FLOAT: a dimension or a plain number? ────────────────────────────────────
//
// Figma floats carry no unit, and a file may leave every scope at ALL_SCOPES
// (the VarCanvas file does), so scopes can only settle it when a designer set
// them. Otherwise the name group decides, and "Remap as…" corrects the rest.

const DIMENSION_SCOPES = new Set([
  'CORNER_RADIUS', 'WIDTH_HEIGHT', 'GAP', 'FONT_SIZE', 'LINE_HEIGHT', 'LETTER_SPACING',
  'PARAGRAPH_SPACING', 'PARAGRAPH_INDENT', 'STROKE_FLOAT', 'EFFECT_FLOAT',
]);
const NUMBER_SCOPES = new Set(['FONT_WEIGHT', 'OPACITY', 'COLOR_OPACITY']);
const NUMBER_NAME = /weight|opacity|alpha|z-?index|ratio|scale|count|order|columns/i;
const DIMENSION_NAME = /spac|size|gap|radius|radii|width|height|padding|margin|inset|grid|stroke|border|indent|offset/i;

export type FloatKind = 'dimension' | 'fontWeight' | 'number';

export function floatKind(name: string, scopes: readonly string[]): FloatKind {
  const scoped = scopes.filter(s => s !== 'ALL_SCOPES');
  if (scoped.includes('FONT_WEIGHT')) { return 'fontWeight'; }
  if (scoped.some(s => NUMBER_SCOPES.has(s))) { return 'number'; }
  if (scoped.some(s => DIMENSION_SCOPES.has(s))) { return 'dimension'; }
  if (/weight/i.test(name)) { return 'fontWeight'; }
  if (NUMBER_NAME.test(name)) { return 'number'; }
  if (DIMENSION_NAME.test(name)) { return 'dimension'; }
  return 'number';
}

export interface MappedValue {
  rawValue: string;
  /** DTCG `$type`, when the value says one. An alias leaves it to be resolved through its target. */
  dtcgType?: string;
  /** Whether the canvas may edit it in v1: COLOR, FLOAT and STRING only. */
  editable: boolean;
  /** Set when the shape was not understood, so the caller can say so. */
  unsupported?: boolean;
}

/** A literal (not an alias) value. */
export function mapLiteral(v: Pick<SnapVariable, 'name' | 'resolvedType' | 'scopes'>, value: SnapValue): MappedValue {
  switch (v.resolvedType) {
    case 'COLOR':
      if (isColor(value) && !('color' in value)) { return { rawValue: rgbaToHex(value), dtcgType: 'color', editable: true }; }
      break;
    case 'FLOAT':
      if (typeof value === 'number') {
        const kind = floatKind(v.name, v.scopes);
        return {
          rawValue: kind === 'dimension' ? `${tidy(value)}px` : tidy(value),
          dtcgType: kind, editable: true,
        };
      }
      break;
    case 'STRING':
      if (typeof value === 'string') {
        return { rawValue: value, dtcgType: /family|typeface|font-?name/i.test(v.name) ? 'fontFamily' : 'string', editable: true };
      }
      break;
    case 'BOOLEAN':
      if (typeof value === 'boolean') { return { rawValue: String(value), dtcgType: 'boolean', editable: false }; }
      break;
    case 'TIMING':
      // The unit is not stated by the API, so the number is shown as it is.
      if (typeof value === 'number') { return { rawValue: tidy(value), dtcgType: 'duration', editable: false }; }
      break;
    case 'EASING':
      if (typeof value === 'object' && value !== null && !isAlias(value)) {
        const e = value as { type?: unknown; easingFunctionCubicBezier?: { x1: number; y1: number; x2: number; y2: number } };
        if (e.easingFunctionCubicBezier) {
          const { x1, y1, x2, y2 } = e.easingFunctionCubicBezier;
          return { rawValue: `cubic-bezier(${tidy(x1)}, ${tidy(y1)}, ${tidy(x2)}, ${tidy(y2)})`, dtcgType: 'cubicBezier', editable: false };
        }
        if (typeof e.type === 'string') { return { rawValue: e.type, dtcgType: 'cubicBezier', editable: false }; }
      }
      break;
  }
  // A type or shape this version does not know: shown, never edited, never an error.
  return { rawValue: `unsupported ${v.resolvedType} value`, editable: false, unsupported: true };
}

// ── Writing: what the canvas's text becomes ──────────────────────────────────
//
// The inverse of `mapLiteral`: the text a person typed on a card, as the value
// Figma stores for that variable's type. Only the types a card can edit (COLOR, FLOAT
// and STRING) have one; the rest are shown and left alone.

export type ParsedValue =
  | { ok: true; value: SnapValue }
  | { ok: false; message: string };

const fail = (message: string): ParsedValue => ({ ok: false, message });

const channel = (n: number) => Math.min(1, Math.max(0, n / 255));

/** `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb(…)` and `rgba(…)`. */
export function parseColor(text: string): SnapColor | undefined {
  const t = text.trim();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(t)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map(c => c + c).join('') : hex;
    const byte = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return { r: channel(byte(0)), g: channel(byte(2)), b: channel(byte(4)), a: full.length === 8 ? channel(byte(6)) : 1 };
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(t);
  if (fn) {
    const alpha = fn[4] === undefined ? 1 : fn[4].endsWith('%') ? parseFloat(fn[4]) / 100 : parseFloat(fn[4]);
    return { r: channel(+fn[1]), g: channel(+fn[2]), b: channel(+fn[3]), a: Math.min(1, Math.max(0, alpha)) };
  }
  return undefined;
}

// A dimension is shown as `16px`, a plain number as `16`; Figma keeps the number.
const NUMBER_TEXT = /^(-?\d+(?:\.\d+)?|-?\.\d+)(?:px)?$/i;

/** Text typed on a card, as the value a variable of `resolvedType` stores. */
export function parseValue(resolvedType: string, text: string): ParsedValue {
  const t = text.trim();
  switch (resolvedType) {
    case 'COLOR': {
      const c = parseColor(t);
      return c ? { ok: true, value: c } : fail('A colour is written #rrggbb, #rrggbbaa or rgb(…).');
    }
    case 'FLOAT': {
      const m = NUMBER_TEXT.exec(t);
      return m ? { ok: true, value: parseFloat(m[1]) } : fail('A number is written 16 or 16px.');
    }
    case 'STRING': {
      const quoted = /^"([\s\S]*)"$/.exec(t) ?? /^'([\s\S]*)'$/.exec(t);
      return { ok: true, value: quoted ? quoted[1] : text };
    }
    default:
      return fail(`A ${resolvedType.toLowerCase()} variable cannot be edited here yet.`);
  }
}

/**
 * The type a text says on its own: a colour, a number, or a quoted string. Plain words say none, since they could be
 * a typo for any type; so typing them on a number is an error, where typing a colour on it is a change of type.
 */
export function explicitType(text: string): 'COLOR' | 'FLOAT' | 'STRING' | undefined {
  const t = text.trim();
  if (parseColor(t)) { return 'COLOR'; }
  if (NUMBER_TEXT.test(t)) { return 'FLOAT'; }
  if (/^"[\s\S]*"$/.test(t) || /^'[\s\S]*'$/.test(t)) { return 'STRING'; }
  return undefined;
}

/** The type of a variable made from this text, when it names no other variable: a colour, a number, or text. */
export function inferType(text: string): 'COLOR' | 'FLOAT' | 'STRING' {
  return explicitType(text) ?? 'STRING';
}

/**
 * What a text links to, when it is a link and nothing else: a variable's path (`→ Primitives/colors/blue-500`, as a
 * card shows a link, which is what a person edits and types) or its CSS name (`var(--blue-500)`, the CSS way of
 * writing it, still accepted). Which variable that is, is for the file to say: see `linkedTo` in write.ts.
 */
export function aliasTarget(text: string): string | undefined {
  const t = text.trim();
  const css = /^var\(\s*(--[A-Za-z0-9_-]+)\s*\)$/.exec(t)?.[1];
  if (css) { return css; }
  return /^(?:→|->)\s*(\S.*)$/.exec(t)?.[1].trim();
}
