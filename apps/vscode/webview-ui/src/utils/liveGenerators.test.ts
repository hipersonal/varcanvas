// VAR-33, acceptance criterion 4: a change on the seed token updates the set live.
import { describe, it, expect } from 'vitest';
import { liveGeneratorWork, seedColourFor, seedHexOf, seedReadsSet } from './liveGenerators';
import { buildRamp } from './rampParams';
import type { ConverterView } from '../../../src/lib/converters';
import type { CollectionEntry, TokenEntry } from '../types';

const tok = (name: string, rawValue: string): TokenEntry => ({
  name, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]), file: 'a.css', level: 0, type: 'color',
} as TokenEntry);

const PARAMS = { steps: 5, stepNames: [100, 300, 500, 700, 900], seedStep: 500, spacing: 0.5, curve: 'linear' as const };
const set: CollectionEntry = {
  id: '--blue', prefix: '--blue', label: 'blue', type: 'color',
  tokens: PARAMS.stepNames.map(s => tok(`--blue-${s}`, '#000000')),
} as CollectionEntry;

const generator = (over: Partial<ConverterView> = {}): ConverterView => ({
  id: 'conv:aaaa1111', kind: 'generator', origin: 'user', live: true, paused: false, status: 'linked', drift: 0,
  targetId: '--blue', seed: '--brand', seedId: '--brand', params: PARAMS, seedSync: '#006EFF', detail: 'brand', ...over,
});

/** A graph holding `tokens` and the given sets. */
const graphOf = (sets: CollectionEntry[], ...tokens: TokenEntry[]) => ({ tokens, collections: sets });

describe('liveGeneratorWork', () => {
  it('does nothing while the seed has the colour the set was made from', () => {
    expect(liveGeneratorWork([generator()], graphOf([set], tok('--brand', '#006eff')))).toEqual([]);
  });

  it('regenerates the set from the seed\'s new colour, with the settings it was made with', () => {
    const [w] = liveGeneratorWork([generator()], graphOf([set], tok('--brand', '#E5484D')));
    expect(w).toMatchObject({ kind: 'regenerate', id: 'conv:aaaa1111', seed: '--brand', seedHex: '#E5484D' });
    if (w.kind !== 'regenerate') { throw new Error('expected a regeneration'); }
    expect(w.ramp).toEqual(buildRamp('#E5484D', PARAMS));
    expect(w.ramp.find(s => s.step === 500)?.hex).toBe('#E5484D');
  });

  it('follows the seed down a chain of references', () => {
    const work = liveGeneratorWork([generator()], graphOf([set], tok('--brand', 'var(--red)'), tok('--red', '#E5484D')));
    expect(work[0]).toMatchObject({ kind: 'regenerate', seedHex: '#E5484D' });
  });

  it('leaves alone a set whose shades were edited while the seed stayed the same', () => {
    const edited = { ...set, tokens: set.tokens.map((t, i) => (i === 0 ? { ...t, rawValue: '#ffffff' } : t)) };
    expect(liveGeneratorWork([generator()], graphOf([edited], tok('--brand', '#006EFF')))).toEqual([]);
  });

  it('takes a baseline, and writes nothing, for a record that kept no seed colour', () => {
    expect(liveGeneratorWork([generator({ seedSync: undefined })], graphOf([set], tok('--brand', '#E5484D'))))
      .toEqual([{ kind: 'baseline', id: 'conv:aaaa1111', seedHex: '#E5484D' }]);
  });

  it('skips a generator that is not live, paused, has no seed token or whose seed is not a colour', () => {
    const red = graphOf([set], tok('--brand', '#E5484D'));
    expect(liveGeneratorWork([generator({ live: false })], red)).toEqual([]);
    expect(liveGeneratorWork([generator({ paused: true })], red)).toEqual([]);
    expect(liveGeneratorWork([generator({ seed: undefined, seedColour: '#006EFF' })], red)).toEqual([]);
    expect(liveGeneratorWork([generator()], graphOf([set], tok('--brand', '16px')))).toEqual([]);
    expect(liveGeneratorWork([generator({ status: 'targetMissing' })], red)).toEqual([]);
  });

  it('counts a change of opacity as a change of colour', () => {
    expect(liveGeneratorWork([generator()], graphOf([set], tok('--brand', '#006EFF80')))[0]).toMatchObject({ seedHex: '#006EFF80' });
  });
});

describe('a seed declared once per theme', () => {
  const themed = (name: string, rawValue: string, theme: string): TokenEntry => ({ ...tok(name, rawValue), theme });
  const light: CollectionEntry = { ...set, theme: 'light', tokens: set.tokens.map(t => ({ ...t, theme: 'light' })) } as CollectionEntry;

  it('reads the seed in the set\'s own theme, whichever declaration comes last', () => {
    const graph = graphOf([light], themed('--brand', '#006eff', 'light'), themed('--brand', '#E5484D', 'dark'));
    expect(liveGeneratorWork([generator()], graph)).toEqual([]);
    const moved = graphOf([light], themed('--brand', '#00A86B', 'light'), themed('--brand', '#E5484D', 'dark'));
    expect(liveGeneratorWork([generator()], moved)[0]).toMatchObject({ kind: 'regenerate', seedHex: '#00A86B' });
  });

  it('is not moved by another theme\'s seed changing', () => {
    const graph = graphOf([light], themed('--brand', '#006eff', 'light'), themed('--brand', '#123456', 'dark'));
    expect(liveGeneratorWork([generator()], graph)).toEqual([]);
  });

  it('takes a theme\'s override of an unthemed seed, for a set declared in that theme', () => {
    const dark: CollectionEntry = { ...set, theme: 'dark', scope: '[data-theme="dark"]' } as CollectionEntry;
    const seed = { ...tok('--brand', '#006eff'), otherDecls: [{ selector: '[data-theme="dark"]', file: 'a.css', rawValue: '#E5484D', theme: 'dark' }] } as TokenEntry;
    expect(seedHexOf(seedColourFor('--brand', dark, graphOf([dark], seed)))).toBe('#E5484D');
    expect(seedHexOf(seedColourFor('--brand', set, graphOf([set], seed)))).toBe('#006EFF');
  });
});

describe('a seed that takes its colour from the set it generates', () => {
  // Each run would change the seed, and so start the next: the set would be written without end.
  it('is not followed, directly or down a chain', () => {
    const direct = graphOf([set], tok('--brand', 'var(--blue-100)'));
    expect(seedReadsSet('--brand', set, direct)).toBe(true);
    expect(seedColourFor('--brand', set, direct)).toBeUndefined();
    expect(liveGeneratorWork([generator()], direct)).toEqual([]);
    expect(liveGeneratorWork([generator({ seedSync: undefined })], direct)).toEqual([]);

    const chained = graphOf([set], tok('--brand', 'var(--accent)'), tok('--accent', 'var(--blue-900)'));
    expect(liveGeneratorWork([generator()], chained)).toEqual([]);
  });

  it('is followed when only another theme\'s declaration reads the set', () => {
    const light: CollectionEntry = { ...set, theme: 'light' } as CollectionEntry;
    const graph = graphOf([light], { ...tok('--brand', '#00A86B'), theme: 'light' }, { ...tok('--brand', 'var(--blue-100)'), theme: 'dark' });
    expect(seedReadsSet('--brand', light, graph)).toBe(false);
    expect(liveGeneratorWork([generator()], graph)[0]).toMatchObject({ kind: 'regenerate', seedHex: '#00A86B' });
  });

  it('stops at a loop of references', () => {
    const loop = graphOf([set], tok('--brand', 'var(--a)'), tok('--a', 'var(--brand)'));
    expect(seedReadsSet('--brand', set, loop)).toBe(false);
  });
});

describe('a generator the host found on a loop', () => {
  // Another converter between the set and its seed: nothing here can see it, so the host says.
  it('is not followed', () => {
    expect(liveGeneratorWork([generator({ loop: true })], graphOf([set], tok('--brand', '#E5484D')))).toEqual([]);
  });
});

describe('seedHexOf', () => {
  it('writes a colour as the record keeps it', () => {
    expect(seedHexOf('#006eff')).toBe('#006EFF');
    expect(seedHexOf('rgb(0 110 255 / 50%)')).toBe('#006EFF80');
    expect(seedHexOf('16px')).toBeUndefined();
  });
});
