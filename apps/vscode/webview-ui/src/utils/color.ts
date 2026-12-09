// ── Colour utility (webview) — TOK-28 ramp engine ──────────────────────────
import type { CSSProperties } from 'react';
//
// All colour maths for the webview lives here so components (e.g. the shade
// generator modal) never embed conversion logic of their own. Backed by the
// project's sanctioned colour library, culori, via its tree-shakeable
// `culori/fn` entry point — only the modes we use are registered.

import {
  useMode, modeRgb, modeOklch, modeHsl,
  parse, formatHex, formatHex8, formatRgb, clampChroma,
} from 'culori/fn';

// Register only the colour spaces the webview needs.
const toRgb   = useMode(modeRgb);
const toOklch = useMode(modeOklch);
const toHsl   = useMode(modeHsl);

// ── HSL helpers (numeric H/S/L inputs in the picker) ───────────────────────

export interface Hsl { h: number; s: number; l: number }

/** Parse a hex string to integer HSL ({ h:0–360, s:0–100, l:0–100 }). */
export function hexToHsl(hex: string): Hsl | null {
  const c = parse(hex);
  if (!c) return null;
  const hsl = toHsl(c);
  return {
    h: Math.round(hsl.h ?? 0),
    s: Math.round((hsl.s ?? 0) * 100),
    l: Math.round((hsl.l ?? 0) * 100),
  };
}

/** Build a hex string from integer HSL. */
export function hslToHex(h: number, s: number, l: number): string {
  return formatHex({ mode: 'hsl', h, s: s / 100, l: l / 100 });
}

/** True when the string parses to a colour culori understands. */
export function isValidColor(str: string): boolean {
  return parse(str) !== undefined;
}

/**
 * Spread onto the OUTER wrapper of a colour sample to add a checkerboard base.
 * Pair with `overflow:'hidden'` on the wrapper and a child div with the actual
 * colour as its background — solid colours cover the pattern; semi-transparent
 * ones let it show through, communicating the alpha visually.
 */
export const CHECKER: CSSProperties = {
  backgroundImage: [
    'linear-gradient(45deg, #e0e0e0 25%, transparent 25%)',
    'linear-gradient(-45deg, #e0e0e0 25%, transparent 25%)',
    'linear-gradient(45deg, transparent 75%, #e0e0e0 75%)',
    'linear-gradient(-45deg, transparent 75%, #e0e0e0 75%)',
  ].join(', '),
  backgroundSize:     '6px 6px',
  backgroundPosition: '0 0, 0 3px, 3px -3px, -3px 0px',
  backgroundColor:    '#fff',
};

/**
 * Pick a readable foreground (near-black or white) for an arbitrary resolved
 * background colour — used by live component samples that only have a single
 * resolved colour to work with (no sibling tokens to pick a paired foreground
 * from). Not a full WCAG contrast check, just an HSL-lightness cutoff.
 */
export function deriveForeground(bgHex: string): string {
  const hsl = hexToHsl(bgHex);
  if (!hsl) return '#111827';
  return hsl.l >= 55 ? '#111827' : '#ffffff';
}

/** A colour's red, green and blue as 0–255 and its alpha as 0–1, or undefined when it does not parse. */
export function rgbaOf(value: string): { r: number; g: number; b: number; alpha: number } | undefined {
  const c = parse(value);
  if (!c) { return undefined; }
  const rgb = toRgb(c);
  return { r: rgb.r * 255, g: rgb.g * 255, b: rgb.b * 255, alpha: rgb.alpha ?? 1 };
}

/** 0–255 channels and a 0–1 alpha as hex: `#rrggbb`, or `#rrggbbaa` when not opaque. */
export function hexOfRgba({ r, g, b, alpha }: { r: number; g: number; b: number; alpha: number }): string {
  const c = { mode: 'rgb' as const, r: r / 255, g: g / 255, b: b / 255, alpha };
  return (alpha < 1 ? formatHex8(c) : formatHex(c)).toUpperCase();
}

/** Normalise any parseable colour to a 6-digit hex (uppercased), or null. */
export function toHex(str: string): string | null {
  const c = parse(str);
  return c ? formatHex(c).toUpperCase() : null;
}

// ── Ramp generation (TOK-28) ───────────────────────────────────────────────

export type CurveMode = 'linear' | 'ease-in' | 'ease-out';
export type StepCount = 5 | 10 | 20;

export interface RampStep {
  /** Numeric scale step, e.g. 50 / 500 / 950. */
  step: number;
  /** sRGB hex, uppercase: 6 digits, or 8 when the step carries transparency (see {@link applyTransparency}). */
  hex: string;
  /** Opacity 0–1. Absent means opaque. */
  alpha?: number;
  /** True for the single step whose lightness is closest to the seed. */
  isSeed: boolean;
}

export interface RampOptions {
  /** Lightness spread, 0–1. Higher = wider light→dark span. Default 0.5. */
  spacing?: number;
  /** Easing applied to the lightness distribution. Default 'linear'. */
  curve?: CurveMode;
  /**
   * The step the seed colour sits on (025…950). Default 500, or the middle one
   * for a scale without a 500. A step the scale does not have lands on the
   * nearest one that it does.
   */
  seedStep?: number;
  /**
   * OKLCH lightness (0–1) of the lightest step, in place of the one `spacing` implies.
   * A lightness below the seed's flattens that side onto the seed.
   */
  lightEnd?: number;
  /** OKLCH lightness (0–1) of the darkest step, in place of the one `spacing` implies. */
  darkEnd?: number;
}

/** Index in `names` of the step nearest `step`. The lighter one wins a tie. */
export function nearestStepIndex(names: readonly number[], step: number): number {
  let best = 0;
  for (let i = 1; i < names.length; i++) {
    if (Math.abs(names[i] - step) < Math.abs(names[best] - step)) { best = i; }
  }
  return best;
}

// Scale-step names per step count (lightest → darkest).
const STEP_NAMES: Record<StepCount, number[]> = {
  5:  [100, 300, 500, 700, 900],
  10: [50, 100, 200, 300, 400, 500, 600, 700, 800, 900],
  20: [25, 50, 100, 150, 200, 250, 300, 350, 400, 450,
       500, 550, 600, 650, 700, 750, 800, 850, 900, 950],
};

/**
 * How many shades to produce, and under which step names.
 *
 * A bare count picks one of the canned scales above. An explicit array *is* the
 * step-name list — which is how an existing set regenerates onto its own steps:
 * a hand-authored ramp like `50,100,200…950` is 11 shades and matches none of
 * the canned scales, so regenerating it through `10` would rename half the set.
 */
export type StepSpec = StepCount | number[];

/** OKLCH lightness (0–1) of a colour, or null when it cannot be parsed. */
export function lightnessOf(value: string): number | null {
  const parsed = parse(value);
  return parsed ? (toOklch(parsed).l ?? 0) : null;
}

/** Opacity (0–1) of a colour: 1 for an opaque or unparseable one. */
export function alphaOf(value: string): number {
  return parse(value)?.alpha ?? 1;
}

/** Distance between two colours in OKLab, for picking the nearest. Infinity when either cannot be parsed. */
export function colourDistance(a: string, b: string): number {
  const pa = parse(a); const pb = parse(b);
  if (!pa || !pb) { return Infinity; }
  const x = toOklch(pa); const y = toOklch(pb);
  const ax = (x.c ?? 0) * Math.cos(((x.h ?? 0) * Math.PI) / 180), ay = (x.c ?? 0) * Math.sin(((x.h ?? 0) * Math.PI) / 180);
  const bx = (y.c ?? 0) * Math.cos(((y.h ?? 0) * Math.PI) / 180), by = (y.c ?? 0) * Math.sin(((y.h ?? 0) * Math.PI) / 180);
  return Math.hypot((x.l ?? 0) - (y.l ?? 0), ax - bx, ay - by);
}

/** Resolve a step spec to its ordered step names (lightest → darkest). */
export function stepNamesFor(spec: StepSpec): number[] {
  return Array.isArray(spec) ? [...spec].sort((a, b) => a - b) : STEP_NAMES[spec];
}

function ease(t: number, curve: CurveMode): number {
  switch (curve) {
    case 'ease-in':  return t * t;
    case 'ease-out': return 1 - (1 - t) * (1 - t);
    default:         return t; // linear
  }
}

/**
 * Generate an N-step colour ramp from a seed, stepped evenly in OKLCH so the
 * progression is perceptually uniform (unlike HSL, which clusters). Hue is held
 * constant; chroma is held at the seed's and clamped back into sRGB gamut at
 * the light/dark extremes (culori `clampChroma`). The step whose target
 * lightness is closest to the seed is pinned to the exact seed colour.
 *
 * @param seedHex  seed colour as hex (#rgb / #rrggbb)
 * @param steps    5 | 10 | 20, or an explicit list of step names to generate onto
 */
export function generateColorRamp(
  seedHex: string,
  steps: StepSpec = 10,
  { spacing = 0.5, curve = 'linear', seedStep, lightEnd, darkEnd }: RampOptions = {},
): RampStep[] {
  const parsed = parse(seedHex);
  if (!parsed) return [];

  const seed = toOklch(parsed);
  const Hs   = seed.h ?? 0;
  const Cs   = seed.c ?? 0;
  const Ls   = seed.l ?? 0.5;

  const names = stepNamesFor(steps);
  const n     = names.length;
  if (n === 0) return [];

  // The seed anchors at `seedStep`, by default the conventional middle step (the
  // "500" slot, or the central index for scales without one). Shades step lighter
  // above it and darker below it, so the seed is always the pinned tone.
  const seedIdx = seedStep !== undefined ? nearestStepIndex(names, seedStep)
    : names.indexOf(500) >= 0 ? names.indexOf(500) : Math.floor((n - 1) / 2);

  // Lightness reach above/below the seed widens with `spacing`.
  const reach = 0.30 + spacing * 0.45;                 // 0.30 … 0.75
  // A dragged end replaces the reach on its side, and never crosses the seed.
  const Lmax  = lightEnd !== undefined ? Math.min(1, Math.max(Ls, lightEnd)) : Math.min(0.97, Ls + reach);   // lightest step
  const Lmin  = darkEnd  !== undefined ? Math.max(0, Math.min(Ls, darkEnd))  : Math.max(0.12, Ls - reach);   // darkest step

  // Target lightness per step: ease outward from the seed on each side.
  const targetL = names.map((_, i) => {
    if (i === seedIdx) return Ls;
    if (i < seedIdx) {
      const t = (seedIdx - i) / seedIdx;               // 0 at seed → 1 at lightest
      return Ls + ease(t, curve) * (Lmax - Ls);
    }
    const t = (i - seedIdx) / (n - 1 - seedIdx);       // 0 at seed → 1 at darkest
    return Ls - ease(t, curve) * (Ls - Lmin);
  });

  return names.map((step, i) => {
    if (i === seedIdx) {
      return { step, hex: (formatHex(parsed) ?? seedHex).toUpperCase(), isSeed: true };
    }
    const inGamut = clampChroma({ mode: 'oklch', l: targetL[i], c: Cs, h: Hs }, 'rgb');
    return { step, hex: formatHex(inGamut).toUpperCase(), isSeed: false };
  });
}

// ── Transparency ───────────────────────────────────────────────────────────
//
// A ramp can fade as well as shade. `opacityRamp` gives one opacity per step,
// `applyTransparency` writes it onto the ramp. Both are the whole of what the
// shade generator's Transparency controls do, so the same ramp can be rebuilt
// from the four inputs (mode, direction, range, curve) alone.

/** Off: opaque, as before. Shades: the lightness ramp plus opacity. Flat: the seed colour in every step, opacity only. */
export type TransparencyMode = 'off' | 'shades' | 'flat';

/** How opacity moves down the steps. `flat` holds every step at the top of the range. */
export type TransparencyDirection = 'increase' | 'decrease' | 'flat';

export interface TransparencyOptions {
  mode:      TransparencyMode;
  direction: TransparencyDirection;
  /** The two ends of the opacity ramp, 0–1. */
  min:       number;
  max:       number;
  /** Easing of the opacity between the ends. Independent of the lightness curve. */
  curve:     CurveMode;
}

export const DEFAULT_TRANSPARENCY: TransparencyOptions = {
  mode: 'off', direction: 'increase', min: 0.1, max: 1, curve: 'linear',
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * One opacity per step, lightest step first.
 *
 *   increase  step 1 is the most opaque (`max`), the last the most transparent (`min`)
 *   decrease  the reverse
 *   flat      every step is `max`
 *
 * The curve eases the movement between the two ends.
 */
export function opacityRamp(
  count: number,
  { direction, min, max, curve }: Pick<TransparencyOptions, 'direction' | 'min' | 'max' | 'curve'>,
): number[] {
  const lo = clamp01(Math.min(min, max));
  const hi = clamp01(Math.max(min, max));
  return Array.from({ length: count }, (_, i) => {
    if (direction === 'flat') { return hi; }
    const t = count > 1 ? ease(i / (count - 1), curve) : 0;
    const [from, to] = direction === 'increase' ? [hi, lo] : [lo, hi];
    // Rounded so the end of the range is exactly its value, not 0.0999…98 (which writes the wrong hex byte).
    return Math.round(clamp01(from + (to - from) * t) * 1000) / 1000;
  });
}

/**
 * Write transparency onto a ramp. In `shades` each step keeps its own colour;
 * in `flat` every step is the seed. A fully opaque step stays a 6-digit hex and
 * a translucent one becomes 8 — the same rule {@link formatColour} follows.
 */
export function applyTransparency(ramp: RampStep[], seedHex: string, options: TransparencyOptions): RampStep[] {
  if (options.mode === 'off') { return ramp; }
  const alphas = opacityRamp(ramp.length, options);
  return ramp.map((step, i) => {
    const alpha = alphas[i];
    const base  = options.mode === 'flat' ? seedHex : step.hex;
    return { ...step, alpha, hex: formatColour(base, 'hex', alpha, '#FFFFFF') };
  });
}

// ── Picker geometry helpers ────────────────────────────────────────────────

/**
 * Plot a colour onto the saturation/lightness square as normalised x/y in
 * [0,1] (x = HSV saturation, y = 1 − HSV value), matching a standard SV picker.
 * Returns null when the colour can't be parsed.
 */
export function hexToSquarePos(hex: string): { x: number; y: number } | null {
  const c = parse(hex);
  if (!c) return null;
  const { r, g, b } = c as { r: number; g: number; b: number };
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const v = max;                       // HSV value
  const s = max === 0 ? 0 : (max - min) / max;
  return { x: s, y: 1 - v };
}

/**
 * The lightness, along the seed's own ramp curve (its hue and chroma, pulled back into
 * gamut), whose plotted point on the square lies nearest `point`. Dragging a ramp end
 * on the square sets the end to this lightness. Null when the seed cannot be parsed.
 */
export function lightnessAtSquarePoint(seedHex: string, point: { x: number; y: number }, samples = 200): number | null {
  const parsed = parse(seedHex);
  if (!parsed) { return null; }
  const seed = toOklch(parsed);
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i <= samples; i++) {
    const l = i / samples;
    const pos = hexToSquarePos(formatHex(clampChroma({ mode: 'oklch', l, c: seed.c ?? 0, h: seed.h ?? 0 }, 'rgb')) ?? '');
    if (!pos) { continue; }
    const d = (pos.x - point.x) ** 2 + (pos.y - point.y) ** 2;
    if (d < bestDist) { bestDist = d; best = l; }
  }
  return best;
}

// ── Single-colour editing ───────────────────────────────────────────────────
//
// What the single-colour modal needs: read a token's colour in whatever form
// the author wrote it, and write the edited colour back in that same form.

export type ColourFormat = 'hex' | 'rgb' | 'hsl' | 'oklch';

export const COLOUR_FORMATS: ColourFormat[] = ['hex', 'rgb', 'hsl', 'oklch'];

/** The notation a colour is written in, so an edit can keep it. Unknown text is treated as hex. */
export function colourFormatOf(value: string): ColourFormat {
  const v = value.trim().toLowerCase();
  if (v.startsWith('rgb'))   { return 'rgb'; }
  if (v.startsWith('hsl'))   { return 'hsl'; }
  if (v.startsWith('oklch')) { return 'oklch'; }
  return 'hex';
}

/** Opacity of a colour, 1 when it has none (or does not parse). */
export function colourAlpha(value: string): number {
  return parse(value)?.alpha ?? 1;
}

/** The opacity the text itself states (`#rrggbbaa`, `rgb(… / .5)`), or undefined when it states none. */
export function explicitAlpha(value: string): number | undefined {
  return parse(value)?.alpha;
}

const round = (n: number, dp: number) => Number(n.toFixed(dp));

/** `hsl(215, 12%, 38%)` — culori's own writer keeps four decimals, which is noise in a token file. */
function formatHslRounded(c: NonNullable<ReturnType<typeof parse>>): string {
  const h = toHsl(c);
  const a = h.alpha !== undefined && h.alpha < 1;
  const parts = `${round(h.h ?? 0, 1)}, ${round((h.s ?? 0) * 100, 1)}%, ${round((h.l ?? 0) * 100, 1)}%`;
  return a ? `hsla(${parts}, ${round(h.alpha!, 2)})` : `hsl(${parts})`;
}

/** `oklch(0.62 0.21 259.8)`; the hue of a grey, which has none, is written as 0. */
function formatOklch(c: NonNullable<ReturnType<typeof parse>>): string {
  const o = toOklch(c);
  const alpha = o.alpha !== undefined && o.alpha < 1 ? ` / ${round(o.alpha, 2)}` : '';
  return `oklch(${round(o.l, 3)} ${round(o.c, 3)} ${round(o.h ?? 0, 1)}${alpha})`;
}

/**
 * Write a colour in `format`. Opacity rides along: a colour with alpha is
 * written as `#rrggbbaa` / `rgba()` / `hsla()` / `oklch(… / a)`, never flattened.
 * `like` is the colour being replaced; a hex written in lowercase stays lowercase.
 */
export function formatColour(colour: string, format: ColourFormat, alpha = 1, like?: string): string {
  const parsed = parse(colour);
  if (!parsed) { return colour; }
  const c = { ...parsed, alpha };
  switch (format) {
    case 'rgb':   return formatRgb(c);
    case 'hsl':   return formatHslRounded(c);
    case 'oklch': return formatOklch(c);
    case 'hex': {
      const hex = alpha < 1 ? formatHex8(c) : formatHex(c);
      return like && like === like.toLowerCase() ? hex.toLowerCase() : hex.toUpperCase();
    }
  }
}

export interface ColourReadout { hex: string; rgb: string; hsl: string; oklch: string; alpha: number }

/** The one colour in every notation the editor offers, or null when it does not parse. */
export function describeColour(value: string): ColourReadout | null {
  const c = parse(value);
  if (!c) { return null; }
  const alpha = c.alpha ?? 1;
  return {
    hex:   formatColour(value, 'hex', alpha),
    rgb:   formatColour(value, 'rgb', alpha),
    hsl:   formatColour(value, 'hsl', alpha),
    oklch: formatColour(value, 'oklch', alpha),
    alpha,
  };
}
