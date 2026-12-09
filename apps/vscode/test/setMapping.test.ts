import { describe, it, expect } from 'vitest';
import { compareSets, setViewOf, type CompareCtx, type SetView } from '../src/lib/setMapping';

const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'];
const HEX   = ['#e0f2ff', '#bfe3ff', '#93ccff', '#60adff', '#3b8dff', '#1a6dff', '#0a53d6', '#0a3fa8', '#0a2d7a', '#0a1d4d'];

const mk = (name: string, rawValue: string) => ({
  name, rawValue,
  refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]),
});

const brand = setViewOf({ prefix: '--color-brand', tokens: STEPS.map((s, i) => mk(`--color-brand-${s}`, HEX[i])) });
const ref   = (s: string) => `var(--color-brand-${s})`;
const primary = (pick: (i: number) => string, steps = STEPS, prefix = '--color-primary'): SetView =>
  setViewOf({ prefix, tokens: steps.map(s => mk(`${prefix}-${s}`, ref(pick(STEPS.indexOf(s))))) });

/** Hex distance, enough for a stub: 0 when equal, large otherwise. */
const ctx: CompareCtx = {
  follow: () => undefined,
  colorDistance: (a, b) => (/^#/.test(a) && /^#/.test(b) ? (a.toLowerCase() === b.toLowerCase() ? 0 : 1) : undefined),
};

describe('setViewOf', () => {
  it('orders steps numerically, not alphabetically', () => {
    const v = setViewOf({ prefix: '--c', tokens: ['900', '50', '100'].map(s => mk(`--c-${s}`, '#000')) });
    expect(v.members.map(m => m.step)).toEqual(['50', '100', '900']);
  });
});

describe('compareSets — by reference (the screenshot)', () => {
  it('recognises a dark set that takes the brand steps in reverse order', () => {
    const dark = primary(i => STEPS[9 - i]);
    const out = compareSets(brand, dark, ctx);
    expect(out).toMatchObject({ relation: 'reversed', mode: 'ref', covered: 10, total: 10, drift: 0 });
    expect(out.members[0]).toMatchObject({ step: '50', verdict: 'reversed', expected: '--color-brand-900', actual: '--color-brand-900' });
  });

  it('recognises the light set as the identity', () => {
    expect(compareSets(brand, primary(i => STEPS[i]), ctx).relation).toBe('identical');
  });

  it('calls a partly reversed set custom, and says which steps are off', () => {
    const dark = primary(i => (i === 3 ? STEPS[3] : STEPS[9 - i]));
    const out = compareSets(brand, dark, ctx);
    expect(out.relation).toBe('custom');
    expect(out.drift).toBe(1);
    expect(out.members.find(m => m.step === '300')).toMatchObject({ verdict: 'same', expected: '--color-brand-600', actual: '--color-brand-300' });
  });

  it('calls a mixture of reversed and identical members custom', () => {
    const mixed = primary(i => (i < 5 ? STEPS[9 - i] : STEPS[i]));
    expect(compareSets(brand, mixed, ctx).relation).toBe('custom');
  });

  it('judges a set that covers only some steps as partial', () => {
    const some = ['50', '100', '800', '900'];
    const dark = primary(i => STEPS[9 - i], some);
    const out = compareSets(brand, dark, ctx);
    expect(out).toMatchObject({ relation: 'partial', covered: 4, total: 10 });
  });

  it('treats a step the input does not have as off-pattern', () => {
    const dark = primary(i => STEPS[9 - i], [...STEPS, '950']);
    const bad = dark.members.find(m => m.step === '950')!;
    expect(compareSets(brand, dark, ctx).members.find(m => m.step === '950')).toMatchObject({ verdict: 'other' });
    expect(bad).toBeDefined();
  });

  it('follows a chain through an intermediate token to reach the input', () => {
    const chained: CompareCtx = { ...ctx, follow: n => (n === '--alias-50' ? '--color-brand-900' : undefined) };
    const dark = setViewOf({
      prefix: '--color-primary',
      tokens: STEPS.map((s, i) => mk(`--color-primary-${s}`, i === 0 ? 'var(--alias-50)' : ref(STEPS[9 - i]))),
    });
    expect(compareSets(brand, dark, chained)).toMatchObject({ relation: 'reversed', mode: 'ref' });
  });
});

describe('compareSets — by value', () => {
  const light = setViewOf({ prefix: '--surface', tokens: STEPS.map((s, i) => mk(`--surface-${s}`, HEX[i])) });

  it('recognises a copy of the ramp in reverse', () => {
    const dark = setViewOf({ prefix: '--surface', theme: 'dark', tokens: STEPS.map((s, i) => mk(`--surface-${s}`, HEX[9 - i])) });
    expect(compareSets(light, dark, ctx)).toMatchObject({ relation: 'reversed', mode: 'value', drift: 0 });
  });

  it('always compares two scopes of one set by value, never by reference', () => {
    // --surface-50: var(--surface-900) inside the dark scope would be a cycle.
    const selfRef = setViewOf({ prefix: '--surface', tokens: STEPS.map((s, i) => mk(`--surface-${s}`, `var(--surface-${STEPS[9 - i]})`)) });
    expect(compareSets(light, selfRef, ctx).mode).toBe('value');
  });

  it('will not call a palindromic ramp reversed — its reversal is itself', () => {
    const pal = setViewOf({ prefix: '--p', tokens: [['50', '#111'], ['500', '#eee'], ['900', '#111']].map(([s, v]) => mk(`--p-${s}`, v)) });
    const same = setViewOf({ prefix: '--p', theme: 'dark', tokens: [['50', '#111'], ['500', '#eee'], ['900', '#111']].map(([s, v]) => mk(`--p-${s}`, v)) });
    const out = compareSets(pal, same, ctx);
    expect(out.relation).toBe('custom');
    expect(out.members.map(m => m.ambiguous)).toEqual([true, true, true]);
  });

  it('will not judge a ramp of one repeated colour', () => {
    const flat = setViewOf({ prefix: '--f', tokens: ['50', '500', '900'].map(s => mk(`--f-${s}`, '#222')) });
    expect(compareSets(flat, { ...flat, theme: 'dark' }, ctx).relation).toBe('custom');
  });

  it('will not judge fewer than three steps', () => {
    const two = setViewOf({ prefix: '--t', tokens: [mk('--t-50', '#111'), mk('--t-900', '#eee')] });
    const rev = setViewOf({ prefix: '--t', theme: 'dark', tokens: [mk('--t-50', '#eee'), mk('--t-900', '#111')] });
    expect(compareSets(two, rev, ctx).relation).toBe('custom');
  });

  it('treats an odd ramp middle as ambiguous but still reversed overall', () => {
    const rev = setViewOf({ prefix: '--surface', theme: 'dark', tokens: STEPS.slice(0, 9).map((s, i) => mk(`--surface-${s}`, HEX[8 - i])) });
    const nine = setViewOf({ prefix: '--surface', tokens: STEPS.slice(0, 9).map((s, i) => mk(`--surface-${s}`, HEX[i])) });
    const out = compareSets(nine, rev, ctx);
    expect(out.relation).toBe('reversed');
    expect(out.members[4].ambiguous).toBe(true);
  });

  it('compares colours by the injected distance, not by spelling', () => {
    const byValue: CompareCtx = {
      follow: () => undefined,
      colorDistance: (a, b) => (a.toLowerCase() === b.toLowerCase() ? 0.005 : 1),
    };
    const dark = setViewOf({ prefix: '--surface', theme: 'dark', tokens: STEPS.map((s, i) => mk(`--surface-${s}`, HEX[9 - i].toUpperCase())) });
    expect(compareSets(light, dark, byValue).relation).toBe('reversed');
  });
});
