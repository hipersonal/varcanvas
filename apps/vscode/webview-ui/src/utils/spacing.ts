// ── Spacing utility (webview) — numeric scale generator ────────────────────
//
// Mirrors generateColorRamp in utils/color.ts, but for numeric spacing scales
// instead of colour ramps. All spacing-scale maths for the webview lives here
// so components (the spacing set generator modal) never embed it themselves.

export type SpacingScaleType = 'linear' | 'geometric' | 'fibonacci';
export type SpacingUnit = 'px' | 'rem' | 'em';

export interface SpacingStep {
  /** Rounded integer used as the token name suffix (e.g. `--space-new-8`). */
  step: number;
  /** Precise scale value, before unit formatting — see formatSpacingValue. */
  value: number;
}

export interface SpacingScaleOptions {
  /** Growth factor for the geometric scale type. Default 2 (power-of-two). */
  ratio?: number;
}

/** Fibonacci-like sequence (1, 2, 3, 5, 8, 13, …), length `count`. */
function fibonacciSequence(count: number): number[] {
  const seq: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i === 0) { seq.push(1); }
    else if (i === 1) { seq.push(2); }
    else { seq.push(seq[i - 1] + seq[i - 2]); }
  }
  return seq;
}

/**
 * Generate a numeric spacing scale. Defaults (base=1, ratio=2, geometric,
 * 8 steps) reproduce the original hardcoded power-of-two scale
 * `[1,2,4,8,16,32,64,128]` exactly, so the dialog is a strict superset of
 * the prior hardcoded behaviour.
 *
 * `step` is derived from `value` by rounding, then nudged up by 1 whenever
 * rounding would collide with the previous step (e.g. fractional rem bases
 * closer together than 1 apart) — token names must stay unique.
 */
export function generateSpacingScale(
  base: number,
  count: number,
  type: SpacingScaleType,
  { ratio = 2 }: SpacingScaleOptions = {},
): SpacingStep[] {
  if (count <= 0 || !(base > 0)) { return []; }

  const raw: number[] = type === 'linear'
    ? Array.from({ length: count }, (_, i) => base * (i + 1))
    : type === 'fibonacci'
    ? fibonacciSequence(count).map(n => base * n)
    : Array.from({ length: count }, (_, i) => base * ratio ** i); // geometric

  let lastStep = -Infinity;
  return raw.map(value => {
    let step = Math.round(value);
    if (step <= lastStep) { step = lastStep + 1; }
    lastStep = step;
    return { step, value };
  });
}

/** Format a scale value for CSS: integer for px, up to 3 decimals otherwise. */
export function formatSpacingValue(value: number, unit: SpacingUnit): string {
  if (unit === 'px') { return `${Math.round(value)}px`; }
  const rounded = Math.round(value * 1000) / 1000;
  return `${rounded}${unit}`;
}
