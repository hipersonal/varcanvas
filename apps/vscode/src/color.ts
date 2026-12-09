// Colour utility — culori-backed hex ↔ DTCG component conversion.
//
// Loads culori via dynamic import('culori/fn') — the tree-shakeable entry
// point that exports definitions without pre-registering any colour spaces.
// Using dynamic import lets a CommonJS extension host load an ESM module
// without a static require() which would fail on the ESM-only culori/fn.
//
// Call initColor() once at extension startup before any hex/component
// conversion. Subsequent calls are no-ops (idempotent guard).

export interface ColorComponents {
  colorSpace: string;
  components: [number, number, number];
  alpha: number;
}

// ── Lazy module state ─────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFn = (...args: any[]) => any;

let _parse:       AnyFn | null = null;
let _formatHex:   AnyFn | null = null;
let _formatHex8:  AnyFn | null = null;
let _toOklch:     AnyFn | null = null;   // converter('oklch') — for ramp generation (TOK-28)
let _clampChroma: AnyFn | null = null;   // clampChroma — brings out-of-gamut OKLCH into sRGB

export async function initColor(): Promise<void> {
  if (_parse) { return; } // idempotent
  const col = await import('culori/fn');
  col.useMode(col.modeRgb);    // sRGB — primary hex ↔ components colour space
  col.useMode(col.modeOklch);  // OKLCH — perceptual ramp generation (TOK-28)
  col.useMode(col.modeHsl);    // HSL  — seed input support
  col.useMode(col.modeHsv);    // HSV  — seed input support
  _parse       = col.parse;
  _formatHex   = col.formatHex;
  _formatHex8  = col.formatHex8;
  _toOklch     = col.converter('oklch');
  _clampChroma = col.clampChroma;
}

// ── Public API ────────────────────────────────────────────────────────────

export function hexToComponents(hex: string): ColorComponents | null {
  if (!_parse) { throw new Error('color: call initColor() before use'); }
  if (!hex.startsWith('#')) { return null; }
  const color = _parse(hex);
  if (!color || color.mode !== 'rgb') { return null; }
  const { r, g, b, alpha = 1 } = color as {
    mode: string; r: number; g: number; b: number; alpha?: number;
  };
  return { colorSpace: 'srgb', components: [r, g, b], alpha };
}

export function componentsToHex({ components, alpha = 1 }: ColorComponents): string {
  if (!_formatHex || !_formatHex8) { throw new Error('color: call initColor() before use'); }
  const [r, g, b] = components;
  const color = { mode: 'rgb' as const, r, g, b };
  return alpha < 1
    ? (_formatHex8({ ...color, alpha }) as string)
    : (_formatHex(color) as string);
}

// ── OKLCH helpers (TOK-28: colour ramp generation) ────────────────────────

/** OKLCH colour components. */
export interface OklchColor {
  /** Lightness, 0 (black) … 1 (white). */
  l: number;
  /** Chroma (colourfulness), 0 … ~0.4. */
  c: number;
  /** Hue angle, 0 … 360. NaN for achromatic colours. */
  h: number;
}

/**
 * Parse any culori-supported string (hex, CSS HSL, CSS HSV) and return its
 * OKLCH components. Returns null when the string cannot be parsed.
 * Requires {@link initColor} to have been called.
 */
export function parseToOklch(colorStr: string): OklchColor | null {
  if (!_parse || !_toOklch) { throw new Error('color: call initColor() before use'); }
  const parsed = (_parse as AnyFn)(colorStr);
  if (!parsed) { return null; }
  const ok = (_toOklch as AnyFn)(parsed) as { mode: string; l?: number; c?: number; h?: number } | null;
  if (!ok || ok.l === undefined) { return null; }
  return { l: ok.l, c: ok.c ?? 0, h: ok.h ?? 0 };
}

/**
 * Convert OKLCH (l, c, h) back to a hex string, clamping chroma to keep the
 * result in sRGB gamut. Requires {@link initColor} to have been called.
 */
export function oklchToHex(l: number, c: number, h: number): string {
  if (!_formatHex || !_clampChroma) { throw new Error('color: call initColor() before use'); }
  const oklch   = { mode: 'oklch' as const, l, c, h };
  const clamped = (_clampChroma as AnyFn)(oklch, 'rgb') as object;
  return (_formatHex as AnyFn)(clamped) as string;
}

/**
 * How far apart two colours are, in OKLab (0 = the same colour; ~0.02 is the
 * smallest difference most people can see). `undefined` when either string is
 * not a colour, or the colour engine is not loaded yet — callers fall back to
 * comparing the text.
 */
export function oklabDistance(a: string, b: string): number | undefined {
  if (!_parse || !_toOklch) { return undefined; }
  const x = parseToOklch(a);
  const y = parseToOklch(b);
  if (!x || !y) { return undefined; }
  const lab = (c: OklchColor) => {
    const rad = Number.isNaN(c.h) ? 0 : (c.h * Math.PI) / 180;
    return { l: c.l, a: c.c * Math.cos(rad), b: c.c * Math.sin(rad) };
  };
  const p = lab(x), q = lab(y);
  return Math.hypot(p.l - q.l, p.a - q.a, p.b - q.b);
}
