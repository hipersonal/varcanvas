import { describe, it, expect } from 'vitest';
import { generateColorRamp } from './color';
import { buildRamp, inferRampParams, rowAt, stepSpecOf, withSetSteps, DEFAULT_RAMP_PARAMS } from './rampParams';

const SEED = '#3B82F6';

describe('generateColorRamp seedStep', () => {
  it('pins the seed on the chosen step', () => {
    const ramp = generateColorRamp(SEED, 10, { seedStep: 300 });
    expect(ramp.find(s => s.isSeed)?.step).toBe(300);
    expect(ramp.find(s => s.step === 300)?.hex).toBe(SEED);
  });
  it('lands on the nearest step when the scale lacks the one asked for', () => {
    expect(generateColorRamp(SEED, 5, { seedStep: 25 }).find(s => s.isSeed)?.step).toBe(100);
    expect(generateColorRamp(SEED, 10, { seedStep: 950 }).find(s => s.isSeed)?.step).toBe(900);
  });
  it('is unchanged without a seedStep', () => {
    expect(generateColorRamp(SEED, 10).find(s => s.isSeed)?.step).toBe(500);
  });
  it('holds the seed at either end without dividing by zero', () => {
    for (const seedStep of [25, 950]) {
      const ramp = generateColorRamp(SEED, 20, { seedStep });
      expect(ramp.every(s => /^#[0-9A-F]{6}$/.test(s.hex))).toBe(true);
    }
  });
});

describe('buildRamp / stepSpecOf', () => {
  it('uses the saved step names, else the canned scale', () => {
    expect(stepSpecOf({ steps: 11, stepNames: [50, 100, 200] })).toEqual([50, 100, 200]);
    expect(stepSpecOf({ steps: 5 })).toBe(5);
    expect(stepSpecOf({ steps: 7 })).toBe(10);
  });
  it('adds transparency when the params carry it', () => {
    const ramp = buildRamp(SEED, { ...DEFAULT_RAMP_PARAMS, transparency: { mode: 'shades', direction: 'increase', curve: 'linear', min: 0.1, max: 1 } });
    expect(ramp[0].alpha).toBe(1);
    expect(ramp[ramp.length - 1].alpha).toBe(0.1);
  });
});

describe('inferRampParams', () => {
  const made = (seedStep: number, spacing: number, steps: number[] = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]) =>
    buildRamp(SEED, { steps: steps.length, stepNames: steps, seedStep, spacing, curve: 'linear' });

  it('finds the step the seed sits on', () => {
    const guess = inferRampParams(made(300, 0.5), SEED);
    expect(guess.seedStep).toBe(300);
    expect(guess.stepNames).toHaveLength(11);
    expect(guess.steps).toBe(11);
  });
  it('recovers the spread', () => {
    for (const spacing of [0.1, 0.3, 0.5]) {
      const guess = inferRampParams(made(500, spacing), SEED);
      expect(Math.abs(guess.spacing - spacing)).toBeLessThanOrEqual(0.02);
    }
  });
  it('reads a different seed against the set', () => {
    const guess = inferRampParams(made(500, 0.3), '#3A80F2');
    expect(guess.seedStep).toBe(500);
  });
  it('reads translucent members as transparency', () => {
    const members = buildRamp(SEED, { ...DEFAULT_RAMP_PARAMS, transparency: { mode: 'shades', direction: 'increase', curve: 'linear', min: 0.2, max: 1 } });
    const guess = inferRampParams(members.map(m => ({ step: m.step, hex: m.hex })), SEED);
    expect(guess.transparency).toMatchObject({ mode: 'shades', direction: 'increase', min: 0.2, max: 1 });
  });
  it('has no transparency for an opaque set', () => {
    expect(inferRampParams(made(500, 0.5), SEED).transparency).toBeUndefined();
  });
  it('falls back to the defaults for a set too small to read', () => {
    expect(inferRampParams([{ step: 500, hex: SEED }], SEED)).toEqual(DEFAULT_RAMP_PARAMS);
  });
});

describe('rowAt', () => {
  const rows = [{ top: 0, bottom: 10 }, { top: 10, bottom: 20 }, { top: 20, bottom: 30 }];
  it('picks the row under the pointer, clamping past either end', () => {
    expect(rowAt(rows, 15)).toBe(1);
    expect(rowAt(rows, -5)).toBe(0);
    expect(rowAt(rows, 99)).toBe(2);
    expect(rowAt([], 5)).toBe(-1);
  });
});

describe('withSetSteps', () => {
  const members = [950, 50, 500, 100].map(step => ({ step }));
  it('gives settings that name no steps the steps of the set they run over', () => {
    expect(withSetSteps({ ...DEFAULT_RAMP_PARAMS, steps: 10 }, members)).toMatchObject({ steps: 4, stepNames: [50, 100, 500, 950] });
  });
  it('leaves settings that name their steps, and a set too small to read', () => {
    const named = { ...DEFAULT_RAMP_PARAMS, steps: 3, stepNames: [100, 500, 900] };
    expect(withSetSteps(named, members)).toBe(named);
    expect(withSetSteps(DEFAULT_RAMP_PARAMS, [{ step: 500 }])).toBe(DEFAULT_RAMP_PARAMS);
  });
});
