// The parameters a colour set was generated with (VAR-33), and the maths around them.
//
// The generator modal's controls are the whole of what makes a ramp, so a set can
// be rebuilt from its seed colour and these alone. They are kept in the sidecar
// (`converters[].params`), which is why the wire shape matches the extension's
// `GeneratorParams`. Pure: no React, no vscode.

import {
  DEFAULT_TRANSPARENCY, alphaOf, applyTransparency, colourDistance, generateColorRamp, lightnessOf, nearestStepIndex,
  type CurveMode, type RampStep, type StepCount, type StepSpec, type TransparencyOptions,
} from './color';

export interface RampParams {
  /** How many shades. */
  steps:     number;
  /** The step names, lightest first. Absent only for a canned 5 / 10 / 20 scale. */
  stepNames?: number[];
  /** The step the seed colour sits on. */
  seedStep:  number;
  /** Lightness spread, 0–1. */
  spacing:   number;
  curve:     CurveMode;
  /** OKLCH lightness of the lightest / darkest step, once an end has been dragged. Absent: `spacing` decides. */
  lightEnd?: number;
  darkEnd?:  number;
  /** Absent while the ramp is opaque. */
  transparency?: TransparencyOptions;
}

export const DEFAULT_SEED_STEP = 500;
export const DEFAULT_RAMP_PARAMS: RampParams = { steps: 10, seedStep: DEFAULT_SEED_STEP, spacing: 0.5, curve: 'linear' };

/** The step spec the engine takes for these params. */
export function stepSpecOf(p: Pick<RampParams, 'steps' | 'stepNames'>): StepSpec {
  if (p.stepNames && p.stepNames.length > 0) { return p.stepNames; }
  return ([5, 10, 20] as number[]).includes(p.steps) ? (p.steps as StepCount) : 10;
}

/** The ramp these params make from `seedHex`: shades, then transparency. Empty when the seed is not a colour. */
export function buildRamp(seedHex: string, p: RampParams): RampStep[] {
  const shades = generateColorRamp(seedHex, stepSpecOf(p), { spacing: p.spacing, curve: p.curve, seedStep: p.seedStep, lightEnd: p.lightEnd, darkEnd: p.darkEnd });
  return p.transparency && p.transparency.mode !== 'off' ? applyTransparency(shades, seedHex, p.transparency) : shades;
}

/**
 * Saved settings that name no steps (a record from before steps were saved) say only "10 shades".
 * Run over a set of another size that would collapse its extra members onto the nearest shade, so
 * such settings take the set's own steps: the ramp is made onto the variables that are there.
 */
export function withSetSteps(params: RampParams, members: ReadonlyArray<{ step: number }>): RampParams {
  if ((params.stepNames?.length ?? 0) > 0 || members.length < 2) { return params; }
  const stepNames = members.map(m => m.step).sort((a, b) => a - b);
  return { ...params, steps: stepNames.length, stepNames };
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/**
 * Best guess at how `members` were generated, read against a seed colour: the
 * starting point when a seed is joined to a set that kept no parameters. The
 * seed lands on the member it is closest to, the spread is read off how far the
 * set's lightest and darkest members sit from it, and a set with translucent
 * members opens with transparency on.
 *
 * It is a guess, not an inverse: a set made by hand has no parameters to
 * recover, so the modal shows the guess and the user adjusts it.
 */
export function inferRampParams(members: ReadonlyArray<{ step: number; hex: string }>, seedHex: string): RampParams {
  const sorted = [...members].sort((a, b) => a.step - b.step);
  if (sorted.length < 2) { return { ...DEFAULT_RAMP_PARAMS }; }
  const stepNames = sorted.map(m => m.step);

  // The member the seed resembles most is the one it replaces; a tie goes to the step nearest 500.
  let seedIdx = 0;
  let nearest = Infinity;
  sorted.forEach((m, i) => {
    const d = colourDistance(seedHex, m.hex);
    if (d < nearest - 1e-6 || (Math.abs(d - nearest) <= 1e-6 && Math.abs(m.step - DEFAULT_SEED_STEP) < Math.abs(sorted[seedIdx].step - DEFAULT_SEED_STEP))) {
      nearest = d; seedIdx = i;
    }
  });
  const seedStep = stepNames[nearestStepIndex(stepNames, sorted[seedIdx].step)];

  const spacing = fitSpacing(sorted, seedHex, seedStep);

  return { steps: stepNames.length, stepNames, seedStep, spacing, curve: 'linear', ...inferTransparency(sorted) };
}

/**
 * The spread whose ramp, run through the engine itself, lies closest to the set.
 * Reading it off the end lightness instead drifts, because the engine's gamut
 * clamp moves the ends. A coarse pass then a fine one, so about thirty ramps.
 */
function fitSpacing(sorted: ReadonlyArray<{ step: number; hex: string }>, seedHex: string, seedStep: number): number {
  const names = sorted.map(m => m.step);
  const cost = (spacing: number) => {
    const ramp = generateColorRamp(seedHex, names, { spacing, seedStep });
    return ramp.reduce((sum, shade, i) => sum + colourDistance(shade.hex, sorted[i].hex.slice(0, 7)), 0);
  };
  let best = DEFAULT_RAMP_PARAMS.spacing;
  let bestCost = Infinity;
  const tryAll = (candidates: number[]) => {
    for (const c of candidates) {
      const v = cost(c);
      // Ties keep the earlier (nearer the default) candidate.
      if (v < bestCost - 1e-9) { best = c; bestCost = v; }
    }
  };
  tryAll([0.5, ...Array.from({ length: 21 }, (_, i) => i * 0.05)]);
  const centre = best;
  tryAll(Array.from({ length: 11 }, (_, i) => round(Math.min(1, Math.max(0, centre - 0.05 + i * 0.01)), 2)));
  return round(best, 2);
}

/** Transparency read off the members' opacity, or nothing while they are all opaque. */
function inferTransparency(sorted: ReadonlyArray<{ hex: string }>): { transparency?: TransparencyOptions } {
  const alphas = sorted.map(m => alphaOf(m.hex));
  const lo = Math.min(...alphas);
  const hi = Math.max(...alphas);
  if (hi >= 1 && lo >= 1) { return {}; }
  const direction = hi - lo < 0.005 ? 'flat'
    : alphas[alphas.length - 1] < alphas[0] ? 'increase' : 'decrease';
  const colours = new Set(sorted.map(m => m.hex.slice(0, 7).toUpperCase()));
  return {
    transparency: {
      ...DEFAULT_TRANSPARENCY,
      mode: colours.size === 1 ? 'flat' : 'shades', direction,
      min: round(lo, 2), max: round(hi, 2),
    },
  };
}

/**
 * The row under a pointer, for dragging the seed along a list of steps. `rows`
 * are the rows' vertical extents top to bottom; a pointer above or below the
 * list picks the first or last row.
 */
export function rowAt(rows: ReadonlyArray<{ top: number; bottom: number }>, y: number): number {
  if (rows.length === 0) { return -1; }
  if (y <= rows[0].top) { return 0; }
  const hit = rows.findIndex(r => y >= r.top && y < r.bottom);
  return hit >= 0 ? hit : rows.length - 1;
}
