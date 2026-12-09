import { describe, it, expect } from 'vitest';
import { literalResolver, loopedConverters } from '../src/lib/converterLoops';
import { buildCompareCtx, expectedMembers, viewConverters, type CardLike, type SidecarConverter } from '../src/lib/converters';
import { planReversalCss } from '../src/lib/converterApply';
import { describeReversal } from '../src/lib/converterMessages';
import { setViewOf } from '../src/lib/setMapping';

const STEPS = ['100', '500', '900'];
const tok = (name: string, rawValue: string, theme?: string) => ({
  name, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]), ...(theme ? { theme } : {}),
});
const set = (prefix: string, values: string[], extra: Partial<CardLike> = {}): CardLike => ({
  id: prefix, prefix, label: prefix.slice(2), scope: ':root',
  tokens: STEPS.map((s, i) => tok(`${prefix}-${s}`, values[i])), ...extra,
});
const lit = (prefix: string) => set(prefix, ['#eeeeee', '#888888', '#111111']);
const reversal = (id: string, source: string, target: string): SidecarConverter => ({
  id, kind: 'setReversal', source: { prefix: source, scope: ':root' }, target: { prefix: target, scope: ':root' },
  params: { mode: 'steps' }, origin: 'user', live: true,
});
const generator = (id: string, seed: string, target: CardLike): SidecarConverter => ({
  id, kind: 'generator', seed, target: { prefix: target.prefix, ...(target.scope ? { scope: target.scope } : {}), ...(target.theme ? { theme: target.theme } : {}) },
  params: { steps: 3, seedStep: 500, spacing: 0.5, curve: 'linear' }, origin: 'user', live: true,
});

describe('loopedConverters — Set Reversals', () => {
  it('finds every converter of a ring', () => {
    const cards = [lit('--a'), lit('--b'), lit('--c')];
    const ring = [reversal('r1', '--a', '--b'), reversal('r2', '--b', '--c'), reversal('r3', '--c', '--a')];
    expect([...loopedConverters(ring, cards, [])].sort()).toEqual(['r1', 'r2', 'r3']);
  });

  it('finds nothing on a chain that does not come back', () => {
    const cards = [lit('--a'), lit('--b'), lit('--c')];
    expect(loopedConverters([reversal('r1', '--a', '--b'), reversal('r2', '--b', '--c')], cards, []).size).toBe(0);
  });

  it('finds a reversal whose input reads its output through var(), with no converter between', () => {
    const a = set('--a', ['var(--b-100)', '#888888', '#111111']);
    expect([...loopedConverters([reversal('r1', '--a', '--b')], [a, lit('--b')], [])]).toEqual(['r1']);
  });

  it('does not count the reversal\'s own aliases as the way back', () => {
    // b's members alias a's once the reversal is applied: that is b reading a, not a reading b.
    const b = set('--b', ['var(--a-900)', 'var(--a-500)', 'var(--a-100)']);
    expect(loopedConverters([reversal('r1', '--a', '--b')], [lit('--a'), b], []).size).toBe(0);
  });
});

describe('loopedConverters — generators', () => {
  it('finds a seed that reads the set it generates, directly or down a chain', () => {
    const brand = lit('--brand');
    expect([...loopedConverters([generator('g1', '--seed', brand)], [brand], [tok('--seed', 'var(--brand-100)')])]).toEqual(['g1']);
    expect([...loopedConverters([generator('g1', '--seed', brand)], [brand], [tok('--seed', 'var(--accent)'), tok('--accent', 'var(--brand-900)')])]).toEqual(['g1']);
  });

  it('finds a loop that goes through a Set Reversal', () => {
    // brand is generated from the seed; mirror is the reversal of brand; the seed reads mirror.
    const brand = lit('--brand');
    const mirror = lit('--mirror');
    const convs = [generator('g1', '--seed', brand), reversal('r1', '--brand', '--mirror')];
    expect([...loopedConverters(convs, [brand, mirror], [tok('--seed', 'var(--mirror-500)')])].sort()).toEqual(['g1', 'r1']);
  });

  it('reads the seed in the generated set\'s theme', () => {
    const light = lit('--brand');
    const seeds = [tok('--seed', '#006eff', 'light'), tok('--seed', 'var(--brand-100)', 'dark')];
    expect(loopedConverters([generator('g1', '--seed', { ...light, theme: 'light' })], [{ ...light, theme: 'light' }], seeds).size).toBe(0);
  });

  it('is fine with a plain seed', () => {
    const brand = lit('--brand');
    expect(loopedConverters([generator('g1', '--seed', brand)], [brand], [tok('--seed', '#006eff')]).size).toBe(0);
  });
});

describe('a converter on a loop is applied by copying values', () => {
  const ring = [lit('--a'), set('--b', ['var(--a-900)', 'var(--a-500)', 'var(--a-100)']), set('--c', ['var(--b-900)', 'var(--b-500)', 'var(--b-100)'])];
  const ctx = buildCompareCtx(ring.flatMap(c => c.tokens));

  it('writes the literal at the end of each chain, not an alias back round the ring', () => {
    // c is a twice reversed, so writing c reversed into a gives a's values in the other order.
    const out = expectedMembers(setViewOf(ring[2]), '--a', literalResolver(ctx));
    expect(out.map(m => m.value)).toEqual(['#111111', '#888888', '#eeeeee']);
  });

  it('keeps aliasing when it is not on a loop', () => {
    expect(expectedMembers(setViewOf(ring[2]), '--a').map(m => m.value)).toEqual(['var(--c-900)', 'var(--c-500)', 'var(--c-100)']);
  });

  it('says it copied, and why, as a warning', () => {
    const css = ':root {\n  --a-100: #eeeeee;\n  --a-500: #888888;\n  --a-900: #111111;\n}\n';
    const plan = planReversalCss(setViewOf(ring[2]), {
      prefix: '--a', scope: ':root', file: 't.css', tokens: STEPS.map(s => ({ name: `--a-${s}`, file: 't.css' })),
    }, () => css, raw => (raw === 'var(--b-900)' ? '#010101' : raw === 'var(--b-100)' ? '#fefefe' : '#888888'));
    expect(plan.copied).toBe(true);
    // --a-100 takes --c-900, which is var(--b-100).
    expect(plan.files.get('t.css')).toContain('--a-100: #fefefe;');
    expect(plan.files.get('t.css')).toContain('--a-900: #010101;');
    const report = describeReversal(plan, 'a');
    expect(report.severity).toBe('warning');
    expect(report.message).toMatch(/loop/i);
  });

  it('is marked on its view, so the canvas can draw it as one', () => {
    const cards = [lit('--a'), lit('--b')];
    const convs = [reversal('r1', '--a', '--b'), reversal('r2', '--b', '--a')];
    const views = viewConverters(convs, cards, buildCompareCtx([]), loopedConverters(convs, cards, []));
    expect(views.map(v => v.loop)).toEqual([true, true]);
  });
});
