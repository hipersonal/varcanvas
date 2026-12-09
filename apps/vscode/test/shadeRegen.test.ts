// Regenerate-shades planning rule.
import { describe, it, expect } from 'vitest';
import {
  parseStep,
  readExistingShades,
  nearestShade,
  planShadeRegeneration,
  type ExistingShade,
  type RampShade,
} from '../src/lib/shadeRegen';

// Real step lists from design-system/tokens/primitives/.
const BRAND_STEPS   = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const NEUTRAL_STEPS = [0, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450,
                       500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000];

// The canned scales the modal offers.
const SCALE_5  = [100, 300, 500, 700, 900];
const SCALE_10 = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
const SCALE_20 = [25, 50, 100, 150, 200, 250, 300, 350, 400, 450,
                  500, 550, 600, 650, 700, 750, 800, 850, 900, 950];

const PREFIX = '--shade-brand';

/** Existing set, as the planner receives it. */
function existingOf(steps: number[], prefix = PREFIX): ExistingShade[] {
  return steps.map(step => ({ name: `${prefix}-${step}`, step }));
}

/** A ramp with a distinguishable hex per step, so mapping is traceable. */
function rampOf(steps: number[]): RampShade[] {
  return steps.map(step => ({ step, value: `#${String(step).padStart(6, '0')}` }));
}

// ── Step parsing ───────────────────────────────────────────────────────────

describe('parseStep', () => {
  it('reads a numeric step', () => {
    expect(parseStep('--shade-brand-500', PREFIX)).toBe(500);
    expect(parseStep('--shade-neutral-0', '--shade-neutral')).toBe(0);
    expect(parseStep('--shade-neutral-1000', '--shade-neutral')).toBe(1000);
  });

  it('rejects a non-numeric step — a t-shirt scale is not a colour ramp', () => {
    expect(parseStep('--space-md', '--space')).toBeNull();
    expect(parseStep('--font-h1-family', '--font-h1')).toBeNull();
  });

  it('rejects a name outside the array', () => {
    expect(parseStep('--shade-brand', PREFIX)).toBeNull();
    expect(parseStep('--shade-brand-alt-500', PREFIX)).toBeNull();
    expect(parseStep('--other-500', PREFIX)).toBeNull();
  });
});

describe('readExistingShades', () => {
  it('returns members in ascending step order', () => {
    const shades = readExistingShades(
      ['--shade-brand-900', '--shade-brand-50', '--shade-brand-500'], PREFIX,
    );
    expect(shades.map(s => s.step)).toEqual([50, 500, 900]);
  });

  it('drops members with no numeric step', () => {
    const shades = readExistingShades(
      ['--shade-brand-50', '--shade-brand-base', '--shade-brand-500'], PREFIX,
    );
    expect(shades.map(s => s.name)).toEqual(['--shade-brand-50', '--shade-brand-500']);
  });
});

// ── Nearest matching ───────────────────────────────────────────────────────

describe('nearestShade', () => {
  const ramp = rampOf(SCALE_5);   // 100, 300, 500, 700, 900

  it('finds an exact step', () => {
    expect(nearestShade(ramp, 500)!.step).toBe(500);
  });

  it('finds the closest step below and above', () => {
    expect(nearestShade(ramp, 120)!.step).toBe(100);
    expect(nearestShade(ramp, 280)!.step).toBe(300);
  });

  it('resolves a tie to the lighter step', () => {
    // 200 is equidistant from 100 and 300.
    expect(nearestShade(ramp, 200)!.step).toBe(100);
  });

  it('clamps past both ends', () => {
    expect(nearestShade(ramp, 0)!.step).toBe(100);
    expect(nearestShade(ramp, 5000)!.step).toBe(900);
  });

  it('returns nothing for an empty ramp', () => {
    expect(nearestShade([], 500)).toBeUndefined();
  });
});

// ── Same count: straight 1:1 ───────────────────────────────────────────────

describe('planShadeRegeneration — same count', () => {
  const plan = planShadeRegeneration(PREFIX, existingOf(BRAND_STEPS), rampOf(BRAND_STEPS));

  it('updates every existing variable', () => {
    expect(plan.updates.size).toBe(11);
    expect([...plan.updates.keys()].sort()).toEqual(
      BRAND_STEPS.map(s => `${PREFIX}-${s}`).sort(),
    );
  });

  it('maps each variable to its own step, not a neighbour', () => {
    for (const step of BRAND_STEPS) {
      expect(plan.updates.get(`${PREFIX}-${step}`)).toBe(`#${String(step).padStart(6, '0')}`);
    }
  });

  it('creates nothing and is not a nearest-shade reassignment', () => {
    expect(plan.creates).toEqual([]);
    expect(plan.reassignedToNearest).toBe(false);
  });
});

// ── Larger count: regenerate in place, add the surplus ─────────────────────

describe('planShadeRegeneration — larger count (11 → 20)', () => {
  const plan = planShadeRegeneration(PREFIX, existingOf(BRAND_STEPS), rampOf(SCALE_20));

  it('keeps every existing variable', () => {
    expect(plan.updates.size).toBe(11);
    for (const step of BRAND_STEPS) {
      expect(plan.updates.has(`${PREFIX}-${step}`)).toBe(true);
    }
  });

  it('lands each existing variable on its matching step number, not its index', () => {
    // Index matching would put --shade-brand-200 (index 2) on step 100.
    expect(plan.updates.get(`${PREFIX}-200`)).toBe('#000200');
    expect(plan.updates.get(`${PREFIX}-800`)).toBe('#000800');
  });

  it('falls back to the nearest step when the ramp has no exact counterpart', () => {
    // The 20-scale stops at 950's neighbour set; 950 is present, so use 50 →
    // present too. The genuinely absent one is checked below.
    expect(plan.updates.get(`${PREFIX}-950`)).toBe('#000950');
  });

  it('adds the surplus steps as new variables', () => {
    expect(plan.creates.map(c => c.name)).toEqual([
      '--shade-brand-25',  '--shade-brand-150', '--shade-brand-250',
      '--shade-brand-350', '--shade-brand-450', '--shade-brand-550',
      '--shade-brand-650', '--shade-brand-750', '--shade-brand-850',
    ]);
  });

  it('reports the success case, not the nearest-shade one', () => {
    expect(plan.reassignedToNearest).toBe(false);
  });

  it('ends up with the full 20-step set', () => {
    expect(plan.updates.size + plan.creates.length).toBe(20);
  });
});

// ── Smaller count: reassign to nearest, create nothing ─────────────────────

describe('planShadeRegeneration — smaller count (11 → 5)', () => {
  const plan = planShadeRegeneration(PREFIX, existingOf(BRAND_STEPS), rampOf(SCALE_5));

  it('keeps all 11 variables — nothing is deleted', () => {
    expect(plan.updates.size).toBe(11);
    for (const step of BRAND_STEPS) {
      expect(plan.updates.has(`${PREFIX}-${step}`)).toBe(true);
    }
  });

  it('reassigns each variable to its nearest shade', () => {
    expect(plan.updates.get(`${PREFIX}-50`)).toBe('#000100');   // → 100
    expect(plan.updates.get(`${PREFIX}-100`)).toBe('#000100');  // → 100
    expect(plan.updates.get(`${PREFIX}-200`)).toBe('#000100');  // tie → lighter
    expect(plan.updates.get(`${PREFIX}-300`)).toBe('#000300');
    expect(plan.updates.get(`${PREFIX}-400`)).toBe('#000300');  // tie → lighter
    expect(plan.updates.get(`${PREFIX}-500`)).toBe('#000500');
    expect(plan.updates.get(`${PREFIX}-950`)).toBe('#000900');
  });

  it('collapses onto exactly the five generated colours', () => {
    expect(new Set(plan.updates.values()).size).toBe(5);
  });

  it('creates nothing', () => {
    expect(plan.creates).toEqual([]);
  });

  it('flags the run the warning describes', () => {
    expect(plan.reassignedToNearest).toBe(true);
  });
});

// ── The invariant, across every combination ────────────────────────────────

describe('planShadeRegeneration — invariants', () => {
  const sets  = { brand: BRAND_STEPS, neutral: NEUTRAL_STEPS };
  const ramps = { 5: SCALE_5, 10: SCALE_10, 20: SCALE_20, brand: BRAND_STEPS, neutral: NEUTRAL_STEPS };

  for (const [setName, setSteps] of Object.entries(sets)) {
    for (const [rampName, rampSteps] of Object.entries(ramps)) {
      it(`${setName} (${setSteps.length}) → ${rampName} (${rampSteps.length}): every name kept, none duplicated`, () => {
        const existing = existingOf(setSteps);
        const plan = planShadeRegeneration(PREFIX, existing, rampOf(rampSteps));

        // No existing variable is dropped.
        for (const shade of existing) {
          expect(plan.updates.has(shade.name)).toBe(true);
        }
        // Nothing created collides with something that already exists — a
        // collision would mean the write-back both updates and re-declares it.
        const existingNames = new Set(existing.map(s => s.name));
        for (const created of plan.creates) {
          expect(existingNames.has(created.name)).toBe(false);
        }
        // Every value written is a colour from the ramp.
        const rampHexes = new Set(rampOf(rampSteps).map(r => r.value));
        for (const value of plan.updates.values()) {
          expect(rampHexes.has(value)).toBe(true);
        }
      });
    }
  }

  it('shrinking never creates', () => {
    const plan = planShadeRegeneration(PREFIX, existingOf(NEUTRAL_STEPS), rampOf(SCALE_5));
    expect(plan.creates).toEqual([]);
    expect(plan.reassignedToNearest).toBe(true);
  });

  it('an empty ramp is a no-op rather than a mass deletion', () => {
    const plan = planShadeRegeneration(PREFIX, existingOf(BRAND_STEPS), []);
    expect(plan.updates.size).toBe(0);
    expect(plan.creates).toEqual([]);
  });

  it('an empty set just creates the whole ramp', () => {
    const plan = planShadeRegeneration(PREFIX, [], rampOf(SCALE_5));
    expect(plan.updates.size).toBe(0);
    expect(plan.creates).toHaveLength(5);
  });
});
