import { describe, it, expect } from 'vitest';
import {
  converterId, detectReversals, evaluateConverter, expectedMembers, findCard, refOfCard,
  renameSetRefs, setHash, syncConverters, viewConverters,
  type CardLike, type ConverterState, type SidecarConverter,
} from '../src/lib/converters';
import { setViewOf, type CompareCtx } from '../src/lib/setMapping';

const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'];
const HEX   = ['#e0f2ff', '#bfe3ff', '#93ccff', '#60adff', '#3b8dff', '#1a6dff', '#0a53d6', '#0a3fa8', '#0a2d7a', '#0a1d4d'];

const tok = (name: string, rawValue: string, layer?: string) => ({
  name, rawValue, layer,
  refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]),
});
const card = (
  id: string, prefix: string, tokens: CardLike['tokens'], extra: Partial<CardLike> = {},
): CardLike => ({ id, prefix, label: prefix.replace(/^--/, ''), tokens, ...extra });

const ctx: CompareCtx = {
  follow: () => undefined,
  colorDistance: (a, b) => (/^#/.test(a) && /^#/.test(b) ? (a.toLowerCase() === b.toLowerCase() ? 0 : 1) : undefined),
};

const brand   = card('--color-brand', '--color-brand', STEPS.map((s, i) => tok(`--color-brand-${s}`, HEX[i])));
const light   = card('--color-primary', '--color-primary',
  STEPS.map(s => tok(`--color-primary-${s}`, `var(--color-brand-${s})`)), { scope: ':root', scopeLabel: ':root' } as never);
const dark    = card('--color-primary@dark', '--color-primary',
  STEPS.map((s, i) => tok(`--color-primary-${s}`, `var(--color-brand-${STEPS[9 - i]})`)), { scope: '[data-theme="dark"]', theme: 'dark' });
const cards = [brand, light, dark];

const empty: ConverterState = { converters: [], dismissed: [] };

describe('detectReversals — the screenshot', () => {
  it('pairs the dark set with the brand set it reverses, and not the light set', () => {
    const found = detectReversals(cards, ctx);
    expect(found).toHaveLength(1);
    expect(found[0].source).toEqual({ prefix: '--color-brand' });
    expect(found[0].target).toEqual({ prefix: '--color-primary', scope: '[data-theme="dark"]', theme: 'dark' });
    expect(found[0].comparison.mode).toBe('ref');
  });

  it('finds a literal dark scope that mirrors its own base set, by value', () => {
    const surface = card('--surface', '--surface', STEPS.map((s, i) => tok(`--surface-${s}`, HEX[i])), { scope: ':root' });
    const surfaceDark = card('--surface@dark', '--surface', STEPS.map((s, i) => tok(`--surface-${s}`, HEX[9 - i])), { scope: '[data-theme="dark"]', theme: 'dark' });
    const found = detectReversals([surface, surfaceDark], ctx);
    expect(found).toHaveLength(1);
    expect(found[0].source.prefix).toBe('--surface');
    expect(found[0].comparison.mode).toBe('value');
  });

  it('never takes over a sparse, partly covered dark set', () => {
    const some = STEPS.filter((_, i) => i % 3 === 0);
    const sparse = card('--color-primary@dark', '--color-primary',
      some.map(s => tok(`--color-primary-${s}`, `var(--color-brand-${STEPS[9 - STEPS.indexOf(s)]})`)), { scope: '[data-theme="dark"]', theme: 'dark' });
    expect(detectReversals([brand, light, sparse], ctx)).toEqual([]);
  });

  it('finds nothing in a project with no reversal', () => {
    expect(detectReversals([brand, light], ctx)).toEqual([]);
  });

  it('ignores sets too small to be a ramp', () => {
    const tiny = card('--t', '--t', [tok('--t-50', '#111'), tok('--t-900', '#eee')]);
    const tinyDark = card('--t@dark', '--t', [tok('--t-50', '#eee'), tok('--t-900', '#111')], { theme: 'dark', scope: '.dark' });
    expect(detectReversals([tiny, tinyDark], ctx)).toEqual([]);
  });
});

describe('identity and lookup', () => {
  it('names a converter for what it writes', () => {
    expect(converterId({ prefix: '--a', scope: '[data-theme="dark"]' })).toBe('rev:--a|[data-theme="dark"]');
    expect(converterId({ prefix: '--a' })).toBe('rev:--a|');
  });

  it('finds a card by prefix and place, not by id', () => {
    expect(findCard(cards, refOfCard(dark))?.id).toBe('--color-primary@dark');
    expect(findCard(cards, { prefix: '--color-primary', scope: ':root' })?.id).toBe('--color-primary');
    expect(findCard(cards, { prefix: '--nope' })).toBeUndefined();
  });

  it('keeps a layer on the reference', () => {
    const layered = card('--l', '--l', [tok('--l-50', '#111', 'tokens')]);
    expect(refOfCard(layered).layer).toBe('tokens');
  });
});

describe('expectedMembers — what applying writes', () => {
  const brandView = setViewOf(brand);

  it('aliases the input when the output is another set', () => {
    const out = expectedMembers(brandView, '--color-primary');
    expect(out[0]).toEqual({ step: '50', name: '--color-primary-50', value: 'var(--color-brand-900)' });
    expect(out[9]).toEqual({ step: '900', name: '--color-primary-900', value: 'var(--color-brand-50)' });
  });

  it('copies the values when the output is another scope of the same set', () => {
    const out = expectedMembers(brandView, '--color-brand');
    expect(out[0].value).toBe(HEX[9]);
  });
});

describe('evaluateConverter', () => {
  const conv = (over: Partial<SidecarConverter> = {}): SidecarConverter => ({
    id: converterId(refOfCard(dark)), kind: 'setReversal',
    source: refOfCard(brand), target: refOfCard(dark),
    params: { mode: 'steps' }, origin: 'detected', live: true, sync: setHash(setViewOf(dark)), ...over,
  });

  it('is in sync when the output is the reversal', () => {
    expect(evaluateConverter(conv(), cards, ctx)).toMatchObject({ status: 'inSync', drift: 0 });
  });

  it('reports a missing end instead of guessing', () => {
    expect(evaluateConverter(conv(), [light, dark], ctx).status).toBe('sourceMissing');
    expect(evaluateConverter(conv(), [brand, light], ctx).status).toBe('targetMissing');
  });

  it('says the output was edited when it no longer matches what was synced', () => {
    const edited = { ...dark, tokens: dark.tokens.map((t, i) => (i === 2 ? tok(t.name, 'var(--color-brand-200)') : t)) };
    expect(evaluateConverter(conv(), [brand, light, edited], ctx)).toMatchObject({ status: 'drifted', drift: 1, cause: 'output' });
  });

  it('says the input moved when the output is exactly what was synced', () => {
    // The brand set gains a step; the dark set is untouched.
    const grown = card(brand.id, brand.prefix, [...brand.tokens, tok('--color-brand-950', '#000')]);
    const ev = evaluateConverter(conv(), [grown, light, dark], ctx);
    expect(ev.status).toBe('drifted');
    expect(ev.cause).toBe('input');
  });

  it('reports a paused link as paused, whatever the sets say', () => {
    expect(evaluateConverter(conv({ paused: true }), cards, ctx).status).toBe('paused');
  });

  it('treats a converter never synced as waiting to be applied, not as edited', () => {
    const { sync: _sync, ...unsynced } = conv();
    const bare = { ...dark, tokens: dark.tokens.map(t => tok(t.name, '#000')) };
    expect(evaluateConverter(unsynced as SidecarConverter, [brand, light, bare], ctx).cause).toBe('input');
  });
});

describe('viewConverters', () => {
  it('resolves card ids for the canvas and captions the node', () => {
    const [state] = [syncConverters(empty, cards, ctx).state];
    const [view] = viewConverters(state.converters, cards, ctx);
    expect(view).toMatchObject({
      status: 'inSync', origin: 'detected', live: true, paused: false, mode: 'ref',
      sourceId: '--color-brand', targetId: '--color-primary@dark', detail: 'color-brand-*',
    });
  });
});

describe('syncConverters', () => {
  it('records a detected reversal once, as live and in sync', () => {
    const { state, changed } = syncConverters(empty, cards, ctx);
    expect(changed).toBe(true);
    expect(state.converters).toHaveLength(1);
    expect(state.converters[0]).toMatchObject({ origin: 'detected', live: true, sync: setHash(setViewOf(dark)) });
  });

  it('changes nothing the second time, and hands back the same state', () => {
    const first = syncConverters(empty, cards, ctx).state;
    const again = syncConverters(first, cards, ctx);
    expect(again.changed).toBe(false);
    expect(again.state).toBe(first);
  });

  it('does not bring back a converter the user dismissed', () => {
    const id = converterId(refOfCard(dark));
    expect(syncConverters({ converters: [], dismissed: [id] }, cards, ctx)).toMatchObject({ changed: false });
  });

  it('pauses a live converter when its output was edited by hand, and leaves the edit alone', () => {
    const first = syncConverters(empty, cards, ctx).state;
    const edited = { ...dark, tokens: dark.tokens.map((t, i) => (i === 0 ? tok(t.name, '#ff0000') : t)) };
    const out = syncConverters(first, [brand, light, edited], ctx);
    expect(out.changed).toBe(true);
    expect(out.state.converters[0].paused).toBe(true);
  });

  it('does not pause when the input moved', () => {
    const first = syncConverters(empty, cards, ctx).state;
    const grown = card(brand.id, brand.prefix, [...brand.tokens, tok('--color-brand-950', '#000')]);
    expect(syncConverters(first, [grown, light, dark], ctx).state.converters[0].paused).toBeUndefined();
  });

  it('leaves a converter whose end has gone in place, so it can come back', () => {
    const first = syncConverters(empty, cards, ctx).state;
    const out = syncConverters(first, [brand, light], ctx);
    expect(out.state.converters).toHaveLength(1);
    expect(out.changed).toBe(false);
  });
});

describe('renameSetRefs', () => {
  it('follows a renamed set in both ends, in the id, and in the dismissed list', () => {
    const state = syncConverters(empty, cards, ctx).state;
    const withDismissed = { ...state, dismissed: ['rev:--color-primary|.x'] };
    const { state: out, changed } = renameSetRefs(withDismissed, '--color-primary', '--accent');
    expect(changed).toBe(true);
    expect(out.converters[0].target.prefix).toBe('--accent');
    expect(out.converters[0].id).toBe('rev:--accent|[data-theme="dark"]');
    expect(out.dismissed).toEqual(['rev:--accent|.x']);
  });

  it('renames the source end too', () => {
    const state = syncConverters(empty, cards, ctx).state;
    expect(renameSetRefs(state, '--color-brand', '--brand').state.converters[0].source.prefix).toBe('--brand');
  });

  it('does nothing when the set is not referenced', () => {
    const state = syncConverters(empty, cards, ctx).state;
    const out = renameSetRefs(state, '--other', '--x');
    expect(out.changed).toBe(false);
    expect(out.state).toBe(state);
  });
});

import { buildCompareCtx } from '../src/lib/converters';

describe('buildCompareCtx', () => {
  const tokens = [
    { name: '--a', rawValue: '#111', refs: [] },
    { name: '--b', rawValue: 'var(--a)', refs: ['--a'] },
    { name: '--c', rawValue: 'var(--b)', refs: ['--b'] },
    { name: '--loop1', rawValue: 'var(--loop2)', refs: ['--loop2'] },
    { name: '--loop2', rawValue: 'var(--loop1)', refs: ['--loop1'] },
  ];
  const c = buildCompareCtx(tokens);

  it('follows one hop at a time', () => {
    expect(c.follow('--c')).toBe('--b');
    expect(c.follow('--a')).toBeUndefined();
    expect(c.follow('--missing')).toBeUndefined();
  });

  it('resolves a chain of aliases to the literal at its end', () => {
    expect(c.resolveValue!('var(--c)')).toBe('#111');
    expect(c.resolveValue!(' #222 ')).toBe('#222');
  });

  it('stops at an unknown name and at a cycle instead of hanging', () => {
    expect(c.resolveValue!('var(--nope)')).toBe('var(--nope)');
    expect(c.resolveValue!('var(--loop1)')).toMatch(/^var\(--loop[12]\)$/);
  });

  it('passes the distance function through only when given one', () => {
    expect(c.colorDistance).toBeUndefined();
    expect(buildCompareCtx(tokens, () => 0).colorDistance).toBeDefined();
  });
});
