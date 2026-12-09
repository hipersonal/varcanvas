// Culori ramp engine — the algorithm both "Generate" and "Regenerate" run on.
import { describe, it, expect } from 'vitest';
import {
  generateColorRamp, stepNamesFor, hexToHsl, isValidColor, toHex,
  applyTransparency, lightnessAtSquarePoint, hexToSquarePos, lightnessOf, colourAlpha, colourFormatOf, describeColour, formatColour, opacityRamp,
} from './color';

// The real step list of design-system/tokens/primitives/shade-brand.json —
// 11 shades, matching none of the canned 5/10/20 scales.
const BRAND_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const SEED = '#006EFF';

describe('stepNamesFor', () => {
  it('resolves the canned scales', () => {
    expect(stepNamesFor(5)).toEqual([100, 300, 500, 700, 900]);
    expect(stepNamesFor(10)).toHaveLength(10);
    expect(stepNamesFor(20)).toHaveLength(20);
  });

  it('passes an explicit list straight through', () => {
    expect(stepNamesFor(BRAND_STEPS)).toEqual(BRAND_STEPS);
  });

  it('sorts an unordered list lightest → darkest', () => {
    expect(stepNamesFor([900, 100, 500])).toEqual([100, 500, 900]);
  });
});

describe('generateColorRamp — canned scales', () => {
  it('produces one entry per step, in order', () => {
    const ramp = generateColorRamp(SEED, 10);
    expect(ramp.map(r => r.step)).toEqual([50, 100, 200, 300, 400, 500, 600, 700, 800, 900]);
  });

  it('pins the seed to the 500 slot, unmodified', () => {
    const ramp = generateColorRamp(SEED, 10);
    const seedStep = ramp.find(r => r.isSeed)!;
    expect(seedStep.step).toBe(500);
    expect(seedStep.hex).toBe('#006EFF');
  });

  it('marks exactly one step as the seed', () => {
    expect(generateColorRamp(SEED, 20).filter(r => r.isSeed)).toHaveLength(1);
  });

  it('runs light → dark', () => {
    const ramp = generateColorRamp(SEED, 10);
    const lightness = ramp.map(r => hexToHsl(r.hex)!.l);
    for (let i = 1; i < lightness.length; i++) {
      expect(lightness[i]).toBeLessThanOrEqual(lightness[i - 1]);
    }
  });

  it('stays in sRGB gamut at both extremes', () => {
    for (const r of generateColorRamp(SEED, 20)) {
      expect(r.hex).toMatch(/^#[0-9A-F]{6}$/);
      expect(isValidColor(r.hex)).toBe(true);
    }
  });
});

describe('generateColorRamp — explicit step names', () => {
  it('generates onto exactly the step names it was given', () => {
    // The point of the whole feature: an 11-step set regenerates onto its own
    // steps, so no variable is renamed.
    expect(generateColorRamp(SEED, BRAND_STEPS).map(r => r.step)).toEqual(BRAND_STEPS);
  });

  it('still pins the seed to 500 when the list contains it', () => {
    const seedStep = generateColorRamp(SEED, BRAND_STEPS).find(r => r.isSeed)!;
    expect(seedStep.step).toBe(500);
    expect(seedStep.hex).toBe('#006EFF');
  });

  it('falls back to the middle step when there is no 500', () => {
    const ramp = generateColorRamp(SEED, [10, 20, 30, 40, 50]);
    expect(ramp.find(r => r.isSeed)!.step).toBe(30);
  });

  it('runs light → dark on an explicit list', () => {
    const lightness = generateColorRamp(SEED, BRAND_STEPS).map(r => hexToHsl(r.hex)!.l);
    for (let i = 1; i < lightness.length; i++) {
      expect(lightness[i]).toBeLessThanOrEqual(lightness[i - 1]);
    }
  });

  it('handles the 22-step shade-neutral shape', () => {
    const neutralSteps = [0, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450,
                          500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000];
    const ramp = generateColorRamp('#7D7D7D', neutralSteps);
    expect(ramp.map(r => r.step)).toEqual(neutralSteps);
    expect(ramp.find(r => r.isSeed)!.step).toBe(500);
  });

  it('handles a single-step list without dividing by zero', () => {
    const ramp = generateColorRamp(SEED, [500]);
    expect(ramp).toHaveLength(1);
    expect(ramp[0].isSeed).toBe(true);
  });

  it('returns nothing for an empty list', () => {
    expect(generateColorRamp(SEED, [])).toEqual([]);
  });

  it('returns nothing for an unparseable seed', () => {
    expect(generateColorRamp('not-a-colour', BRAND_STEPS)).toEqual([]);
  });
});

describe('generateColorRamp — options still apply to explicit lists', () => {
  it('widens the light→dark span as spacing increases', () => {
    const narrow = generateColorRamp(SEED, BRAND_STEPS, { spacing: 0 });
    const wide   = generateColorRamp(SEED, BRAND_STEPS, { spacing: 1 });
    const span = (r: ReturnType<typeof generateColorRamp>) =>
      hexToHsl(r[0].hex)!.l - hexToHsl(r[r.length - 1].hex)!.l;
    expect(span(wide)).toBeGreaterThan(span(narrow));
  });

  it('changes the distribution with the curve, keeping the seed fixed', () => {
    const linear = generateColorRamp(SEED, BRAND_STEPS, { curve: 'linear' });
    const easeIn = generateColorRamp(SEED, BRAND_STEPS, { curve: 'ease-in' });
    expect(easeIn.map(r => r.hex)).not.toEqual(linear.map(r => r.hex));
    expect(toHex(easeIn.find(r => r.isSeed)!.hex)).toBe(toHex(SEED));
  });
});

describe('single-colour editing', () => {
  it('reads the notation a colour is written in', () => {
    expect(colourFormatOf('#006EFF')).toBe('hex');
    expect(colourFormatOf('rgb(0, 110, 255)')).toBe('rgb');
    expect(colourFormatOf('rgba(0 110 255 / 0.5)')).toBe('rgb');
    expect(colourFormatOf('hsl(216 100% 50%)')).toBe('hsl');
    expect(colourFormatOf('OKLCH(0.6 0.2 260)')).toBe('oklch');
  });

  it('writes a colour in each notation', () => {
    expect(formatColour('#006EFF', 'hex')).toBe('#006EFF');
    expect(formatColour('#006EFF', 'rgb')).toBe('rgb(0, 110, 255)');
    expect(formatColour('#006EFF', 'hsl')).toMatch(/^hsl\(21\d(\.\d+)?, 100%, 50%\)$/);
    expect(formatColour('#006EFF', 'oklch')).toMatch(/^oklch\(0\.\d+ 0\.\d+ 2\d\d(\.\d)?\)$/);
  });

  it('rounds hsl to a readable precision', () => {
    expect(formatColour('#555f6d', 'hsl')).toBe('hsl(215, 12.4%, 38%)');
  });

  it('keeps a lowercase hex lowercase', () => {
    expect(formatColour('#006EFF', 'hex', 1, '#ffffff')).toBe('#006eff');
    expect(formatColour('#006EFF', 'hex', 1, '#FFFFFF')).toBe('#006EFF');
  });

  it('carries opacity through every notation instead of flattening it', () => {
    expect(colourAlpha('#006eff80')).toBeCloseTo(0.5, 1);
    expect(colourAlpha('#006eff')).toBe(1);
    expect(formatColour('#006EFF', 'hex', 0.5)).toBe('#006EFF80');
    expect(formatColour('#006EFF', 'rgb', 0.5)).toBe('rgba(0, 110, 255, 0.5)');
    expect(formatColour('#006EFF', 'oklch', 0.5)).toMatch(/ \/ 0\.5\)$/);
    expect(formatColour('#006EFF', 'hsl', 0.5)).toMatch(/^hsla\(.*, 0\.5\)$/);
  });

  it('describes one colour in every notation', () => {
    const d = describeColour('rgb(255, 255, 255)')!;
    expect(d.hex).toBe('#FFFFFF');
    expect(d.rgb).toBe('rgb(255, 255, 255)');
    expect(d.oklch).toMatch(/^oklch\(1 0 /);
    expect(describeColour('not a colour')).toBeNull();
  });

  it('round-trips a colour through its own notation', () => {
    for (const f of ['hex', 'rgb', 'hsl', 'oklch'] as const) {
      const out = formatColour('#3a7bd5', f);
      expect(toHex(out)).toBe('#3A7BD5');
    }
  });
});

describe('opacityRamp', () => {
  const base = { min: 0.1, max: 1, curve: 'linear' as const };

  it('fades from the top of the range to the bottom when transparency increases', () => {
    const r = opacityRamp(10, { ...base, direction: 'increase' });
    expect(r[0]).toBe(1);
    expect(r[9]).toBeCloseTo(0.1);
    expect(r[5]).toBeCloseTo(0.5);
  });

  it('runs the other way when it decreases', () => {
    const r = opacityRamp(10, { ...base, direction: 'decrease' });
    expect(r[0]).toBeCloseTo(0.1);
    expect(r[9]).toBe(1);
  });

  it('holds every step at the top of the range when flat', () => {
    expect(opacityRamp(5, { ...base, direction: 'flat', max: 0.4 })).toEqual([0.4, 0.4, 0.4, 0.4, 0.4]);
  });

  it('eases the movement without moving the ends', () => {
    const lin = opacityRamp(5, { ...base, direction: 'increase' });
    const inn = opacityRamp(5, { ...base, direction: 'increase', curve: 'ease-in' });
    const out = opacityRamp(5, { ...base, direction: 'increase', curve: 'ease-out' });
    expect([inn[0], inn[4]]).toEqual([lin[0], lin[4]]);
    expect([out[0], out[4]]).toEqual([lin[0], lin[4]]);
    expect(inn[1]).toBeGreaterThan(lin[1]);   // ease-in: slow to start fading
    expect(out[1]).toBeLessThan(lin[1]);      // ease-out: fades fast first
  });

  it('is monotonic and stays inside 0–1', () => {
    for (const curve of ['linear', 'ease-in', 'ease-out'] as const) {
      const r = opacityRamp(20, { direction: 'increase', min: -1, max: 2, curve });
      for (let i = 1; i < r.length; i++) { expect(r[i]).toBeLessThanOrEqual(r[i - 1]); }
      expect(Math.max(...r)).toBeLessThanOrEqual(1);
      expect(Math.min(...r)).toBeGreaterThanOrEqual(0);
    }
  });

  it('treats the range as unordered', () => {
    expect(opacityRamp(3, { ...base, direction: 'increase', min: 1, max: 0.1 }))
      .toEqual(opacityRamp(3, { ...base, direction: 'increase' }));
  });

  it('copes with a single step', () => {
    expect(opacityRamp(1, { ...base, direction: 'increase' })).toEqual([1]);
    expect(opacityRamp(0, { ...base, direction: 'increase' })).toEqual([]);
  });
});

describe('applyTransparency', () => {
  const ramp = generateColorRamp(SEED, 10);
  const on = { mode: 'shades' as const, direction: 'increase' as const, min: 0.1, max: 1, curve: 'linear' as const };

  it('leaves the ramp alone when off', () => {
    expect(applyTransparency(ramp, SEED, { ...on, mode: 'off' })).toBe(ramp);
  });

  it('keeps each shade and gives it an opacity in shades mode', () => {
    const out = applyTransparency(ramp, SEED, on);
    expect(out).toHaveLength(ramp.length);
    expect(out[0].hex).toBe(ramp[0].hex);                       // fully opaque: still 6 digits
    expect(out[9].hex).toBe(ramp[9].hex + '1A');                // 10% = 0x1A
    expect(out[5].isSeed).toBe(true);
    expect(out.map(s => s.step)).toEqual(ramp.map(s => s.step));
  });

  it('puts the seed in every step in flat mode', () => {
    const out = applyTransparency(ramp, SEED, { ...on, mode: 'flat' });
    expect(new Set(out.map(s => s.hex.slice(0, 7)))).toEqual(new Set(['#006EFF']));
    expect(out[0].hex).toBe('#006EFF');
    expect(out[9].hex).toBe('#006EFF1A');
  });

  it('writes a flat direction as one opacity on every step', () => {
    const out = applyTransparency(ramp, SEED, { ...on, direction: 'flat', max: 0.5 });
    expect(new Set(out.map(s => s.hex.slice(7)))).toEqual(new Set(['80']));
    expect(out.every(s => s.alpha === 0.5)).toBe(true);
  });

  it('reads back as the colour it was asked for', () => {
    const out = applyTransparency(ramp, SEED, { ...on, mode: 'flat' });
    expect(colourAlpha(out[5].hex)).toBeCloseTo(0.5, 1);
    expect(toHex(out[5].hex)).toBe('#006EFF');
  });
});

describe('generateColorRamp — dragged ends', () => {
  const light = (hex: string) => lightnessOf(hex) ?? 0;

  it('puts the lightest and darkest steps at the lightness given, the seed still pinned', () => {
    const ramp = generateColorRamp(SEED, 10, { lightEnd: 0.8, darkEnd: 0.3 });
    expect(light(ramp[0].hex)).toBeCloseTo(0.8, 1);
    expect(light(ramp[9].hex)).toBeCloseTo(0.3, 1);
    expect(ramp.find(s => s.isSeed)?.hex).toBe(SEED);
  });

  it('moves one end without the other', () => {
    const base = generateColorRamp(SEED, 10, { spacing: 0.5 });
    const dragged = generateColorRamp(SEED, 10, { spacing: 0.5, darkEnd: 0.4 });
    expect(dragged.slice(0, 6).map(s => s.hex)).toEqual(base.slice(0, 6).map(s => s.hex));
    expect(light(dragged[9].hex)).toBeGreaterThan(light(base[9].hex));
  });

  it('never lets an end cross the seed', () => {
    const seedL = light(SEED);
    const ramp = generateColorRamp(SEED, 10, { lightEnd: seedL - 0.2 });
    expect(light(ramp[0].hex)).toBeCloseTo(seedL, 1);
  });
});

describe('lightnessAtSquarePoint', () => {
  it('finds the lightness of a sample from where it is plotted', () => {
    const ramp = generateColorRamp(SEED, 10);
    // Near white every lightness plots to about the same point, so the light end is tried a step in.
    for (const shade of [ramp[2], ramp[8]]) {
      const l = lightnessAtSquarePoint(SEED, hexToSquarePos(shade.hex)!);
      expect(l).toBeCloseTo(lightnessOf(shade.hex)!, 1);
    }
  });

  it('is null for a seed that is not a colour', () => {
    expect(lightnessAtSquarePoint('nope', { x: 0.5, y: 0.5 })).toBeNull();
  });
});
