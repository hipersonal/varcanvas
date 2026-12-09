// The colour-ramp generator converter kind (VAR-33): a seed token joined to a set.
import { describe, it, expect } from 'vitest';
import {
  attachConverterEnd, upsertGenerator, DEFAULT_GENERATOR_PARAMS, evaluateConverter, isGenerator, markGeneratorSeed,
  normaliseGeneratorParams, renameSeedRefs, syncConverters, viewConverters,
  type CardLike, type ConverterState, type SidecarConverter,
} from '../src/lib/converters';
import { buildCompareCtx } from '../src/lib/converters';
import { normaliseConverters } from '../src/lib/sidecar';

const tok = (name: string, rawValue: string) => ({ name, rawValue, refs: [] as string[] });
const STEPS = ['50', '100', '200', '300', '400', '500'];
const card = (id: string, prefix: string, extra: Partial<CardLike> = {}): CardLike => ({
  id, prefix, label: prefix.replace(/^--/, ''), tokens: STEPS.map(s => tok(`${prefix}-${s}`, '#000000')), ...extra,
});

const blue  = card('--global-blue', '--global-blue');
const green = card('--global-green', '--global-green');
const seed  = tok('--blue-seed', '#006eff');
const ctx   = buildCompareCtx([seed, ...blue.tokens, ...green.tokens]);
const empty: ConverterState = { converters: [], dismissed: [] };
const ref = (prefix: string) => ({ prefix });

const must = <T extends object>(r: T | { refused: string }): T => {
  if ('refused' in r) { throw new Error(`refused: ${r.refused}`); }
  return r as T;
};

describe('upsertGenerator', () => {
  it('records a seed joined to a set, as a hand-made generator', () => {
    const r = must(upsertGenerator(empty, 'conv:aaaa1111', { seed: '--blue-seed', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS, { takeOver: true }));
    expect(r.created).toBe(true);
    expect(r.state.converters).toEqual([{
      id: 'conv:aaaa1111', kind: 'generator', seed: '--blue-seed', target: ref('--global-blue'),
      params: DEFAULT_GENERATOR_PARAMS, origin: 'user', live: true,
    }]);
  });

  it('keeps the colour typed into the modal when there is no seed token', () => {
    const r = must(upsertGenerator(empty, 'conv:aaaa1111', { seedColour: '#006EFF', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    expect(r.state.converters[0]).toMatchObject({ seedColour: '#006EFF', target: ref('--global-blue') });
    expect(r.state.converters[0].seed).toBeUndefined();
  });

  it('updates the generator a set already has instead of adding a second', () => {
    const first = must(upsertGenerator(empty, 'conv:aaaa1111', { seedColour: '#006EFF', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    const params = { ...DEFAULT_GENERATOR_PARAMS, seedStep: 300, spacing: 0.2 };
    const second = must(upsertGenerator(first.state, 'conv:bbbb2222', { seed: '--blue-seed', target: ref('--global-blue') }, params));
    expect(second.created).toBe(false);
    expect(second.state.converters).toHaveLength(1);
    expect(second.state.converters[0]).toMatchObject({ id: 'conv:aaaa1111', seed: '--blue-seed', params });
    expect(second.state.converters[0].seedColour).toBeUndefined();
  });

  it('reports no change when nothing differs', () => {
    const a = must(upsertGenerator(empty, 'conv:aaaa1111', { seed: '--blue-seed', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    const again = must(upsertGenerator(a.state, 'conv:bbbb2222', { seed: '--blue-seed', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    expect(again.changed).toBe(false);
    expect(again.state).toBe(a.state);
  });

  it('takes a set from another writer only when asked: a set has one writer', () => {
    const reversal: ConverterState = { converters: [{
      id: 'rev:x|', kind: 'setReversal', source: ref('--global-green'), target: ref('--global-blue'),
      params: { mode: 'steps' }, origin: 'detected', live: true,
    }], dismissed: [] };
    const quiet = must(upsertGenerator(reversal, 'conv:aaaa1111', { seedColour: '#006EFF', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    expect(quiet.changed).toBe(false);
    expect(quiet.state).toBe(reversal);

    const taken = must(upsertGenerator(reversal, 'conv:aaaa1111', { seed: '--blue-seed', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS, { takeOver: true }));
    expect(taken.displaced?.id).toBe('rev:x|');
    expect(taken.state.converters.find(c => c.id === 'rev:x|')?.target).toBeUndefined();
  });

  it('lets one seed feed several sets', () => {
    const a = must(upsertGenerator(empty, 'conv:aaaa1111', { seed: '--blue-seed', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    const b = must(upsertGenerator(a.state, 'conv:bbbb2222', { seed: '--blue-seed', target: ref('--global-green') }, DEFAULT_GENERATOR_PARAMS));
    expect(b.state.converters).toHaveLength(2);
  });

  it('refuses a seed that is one of the set\'s own tokens', () => {
    expect(upsertGenerator(empty, 'conv:aaaa1111', { seed: '--global-blue-500', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS, { targetMembers: blue.tokens.map(t => t.name) }))
      .toEqual({ refused: 'seedInSet' });
  });
});

describe('evaluating a generator', () => {
  const gen = (over: Partial<SidecarConverter> = {}): SidecarConverter => ({
    id: 'conv:aaaa1111', kind: 'generator', seed: '--blue-seed', target: ref('--global-blue'),
    params: DEFAULT_GENERATOR_PARAMS, origin: 'user', live: true, ...over,
  });
  const status = (c: SidecarConverter) => evaluateConverter(c, [blue, green], ctx).status;

  it('is linked while both ends are there, and claims nothing about the set', () => {
    expect(status(gen())).toBe('linked');
  });

  it('waits when an end is missing', () => {
    expect(status(gen({ seed: undefined }))).toBe('incomplete');
    expect(status(gen({ target: undefined }))).toBe('incomplete');
    // A colour typed into the modal is an input too, though it draws no line.
    expect(status(gen({ seed: undefined, seedColour: '#006EFF' }))).toBe('linked');
  });

  it('reports a seed that is gone, and a set that is gone', () => {
    expect(status(gen({ seed: '--missing' }))).toBe('sourceMissing');
    expect(status(gen({ target: ref('--nope') }))).toBe('targetMissing');
  });

  it('is shown with its seed, and the open end named', () => {
    const [v] = viewConverters([gen()], [blue, green], ctx);
    expect(v).toMatchObject({ kind: 'generator', status: 'linked', seed: '--blue-seed', seedId: '--blue-seed', targetId: '--global-blue', detail: 'blue-seed' });
    expect(v.sourceId).toBeUndefined();
    expect(v.params).toEqual(DEFAULT_GENERATOR_PARAMS);
    const [open] = viewConverters([gen({ seed: undefined })], [blue], ctx);
    expect(open.open).toBe('input');
  });
});

describe('beside Set Reversals', () => {
  it('is left alone by the sync that detects and pauses reversals', () => {
    const conv: SidecarConverter = {
      id: 'conv:aaaa1111', kind: 'generator', seed: '--blue-seed', target: ref('--global-blue'),
      params: DEFAULT_GENERATOR_PARAMS, origin: 'user', live: true,
    };
    const r = syncConverters({ converters: [conv], dismissed: [] }, [blue, green], ctx);
    expect(r.changed).toBe(false);
    expect(r.state.converters[0]).toBe(conv);
  });

  it('does not take a seed on its input end', () => {
    const a = must(upsertGenerator(empty, 'conv:aaaa1111', { seed: '--blue-seed', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    expect(attachConverterEnd(a.state, 'conv:aaaa1111', 'source', ref('--global-green'))).toEqual({ refused: 'unknown' });
  });

  it('is told apart by its kind', () => {
    expect(isGenerator({ kind: 'generator' })).toBe(true);
    expect(isGenerator({ kind: 'setReversal' })).toBe(false);
  });
});

describe('a renamed seed', () => {
  it('is followed by the generators that read it', () => {
    const a = must(upsertGenerator(empty, 'conv:aaaa1111', { seed: '--blue-seed', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    const r = renameSeedRefs(a.state, '--blue-seed', '--brand-seed');
    expect(r.changed).toBe(true);
    expect(r.state.converters[0].seed).toBe('--brand-seed');
    expect(renameSeedRefs(a.state, '--unrelated', '--x').changed).toBe(false);
  });
});

describe('the sidecar', () => {
  const written = [{
    id: 'conv:aaaa1111', kind: 'generator', seed: '--blue-seed', target: { prefix: '--global-blue', scope: ':root' },
    params: {
      steps: 4, stepNames: [100, 300, 500, 700], seedStep: 300, spacing: 0.7, curve: 'ease-in',
      transparency: { mode: 'shades', direction: 'increase', curve: 'linear', min: 0.2, max: 1 },
    }, origin: 'user', live: true,
  }];

  it('reads back what it wrote', () => {
    expect(normaliseConverters(written)).toEqual(written);
  });

  it('keeps the colour of a set generated without a seed token', () => {
    const [c] = normaliseConverters([{ id: 'conv:dddd4444', kind: 'generator', seedColour: '#006eff', target: { prefix: '--a' } }]);
    expect(c.seedColour).toBe('#006EFF');
    expect(normaliseConverters([{ id: 'conv:eeee5555', kind: 'generator', seedColour: 'blue', target: { prefix: '--a' } }])[0].seedColour).toBeUndefined();
  });

  it('keeps one still waiting for an end, and drops a malformed seed', () => {
    const [waiting] = normaliseConverters([{ id: 'conv:bbbb2222', kind: 'generator', target: { prefix: '--a' } }]);
    expect(waiting.seed).toBeUndefined();
    expect(normaliseConverters([{ id: 'conv:cccc3333', kind: 'generator', seed: 'blue seed', target: { prefix: '--a' } }])[0].seed).toBeUndefined();
  });

  it('keeps the dragged ramp ends, clamped to 0–1, and nothing when there are none (VAR-216)', () => {
    expect(normaliseGeneratorParams({ lightEnd: 0.9, darkEnd: 0.25 })).toMatchObject({ lightEnd: 0.9, darkEnd: 0.25 });
    expect(normaliseGeneratorParams({ lightEnd: 4, darkEnd: -1 })).toMatchObject({ lightEnd: 1, darkEnd: 0 });
    const none = normaliseGeneratorParams({ lightEnd: 'light', darkEnd: NaN });
    expect(none).not.toHaveProperty('lightEnd');
    expect(none).not.toHaveProperty('darkEnd');
    expect(normaliseGeneratorParams({ darkEnd: 0.3 })).not.toHaveProperty('lightEnd');
  });

  it('replaces unusable params with the defaults', () => {
    expect(normaliseGeneratorParams({ steps: 7, spacing: 'wide', curve: 'bumpy' })).toEqual(DEFAULT_GENERATOR_PARAMS);
    expect(normaliseGeneratorParams({ spacing: 5 }).spacing).toBe(1);
    expect(normaliseGeneratorParams({ seedStep: 12 }).seedStep).toBe(500);
    expect(normaliseGeneratorParams({ seedStep: 950 }).seedStep).toBe(950);
    expect(normaliseGeneratorParams({ stepNames: [900, 100, 100, 500] })).toMatchObject({ stepNames: [100, 500, 900], steps: 3 });
    expect(normaliseGeneratorParams({ stepNames: [500] }).stepNames).toBeUndefined();
    expect(normaliseGeneratorParams({ transparency: { mode: 'off' } }).transparency).toBeUndefined();
    expect(normaliseGeneratorParams(undefined)).toEqual(DEFAULT_GENERATOR_PARAMS);
  });

  it('still reads Set Reversals as before', () => {
    const [rev] = normaliseConverters([{ id: 'rev:x|', kind: 'setReversal', source: { prefix: '--a' }, target: { prefix: '--b' } }]);
    expect(rev).toMatchObject({ kind: 'setReversal', params: { mode: 'steps' } });
  });
});

// Acceptance criterion 4: a change on the seed token updates the set live. The record keeps the
// seed's colour the set was last made from, so the webview can tell the seed moving from a shade edited.
describe('the seed colour a live set was made from', () => {
  const made = must(upsertGenerator(empty, 'conv:aaaa1111', { seed: '--blue-seed', seedSync: '#006EFF', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS, { takeOver: true }));

  it('is kept with a seed token, and shown', () => {
    expect(made.state.converters[0].seedSync).toBe('#006EFF');
    expect(viewConverters(made.state.converters, [blue], ctx)[0].seedSync).toBe('#006EFF');
  });

  it('moves on when the set is generated again from a new colour', () => {
    const again = must(upsertGenerator(made.state, 'conv:ffff0000', { seed: '--blue-seed', seedSync: '#0050C0', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    expect(again.changed).toBe(true);
    expect(again.state.converters).toHaveLength(1);
    expect(again.state.converters[0].seedSync).toBe('#0050C0');
  });

  it('is not kept for a colour typed into the modal, which has nothing to follow', () => {
    const typed = must(upsertGenerator(empty, 'conv:aaaa1111', { seedColour: '#006EFF', seedSync: '#006EFF', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS));
    expect(typed.state.converters[0].seedSync).toBeUndefined();
  });

  it('can be taken as a baseline without generating, for a record from before it was kept', () => {
    const old = must(upsertGenerator(empty, 'conv:aaaa1111', { seed: '--blue-seed', target: ref('--global-blue') }, DEFAULT_GENERATOR_PARAMS, { takeOver: true }));
    const r = markGeneratorSeed(old.state, 'conv:aaaa1111', '#006EFF');
    expect(r.changed).toBe(true);
    expect(r.state.converters[0].seedSync).toBe('#006EFF');
    expect(markGeneratorSeed(r.state, 'conv:aaaa1111', '#006EFF').changed).toBe(false);
    expect(markGeneratorSeed(r.state, 'conv:nope0000', '#000000').changed).toBe(false);
  });

  it('is read back from the sidecar, and dropped when malformed or without a seed token', () => {
    expect(normaliseConverters(made.state.converters)[0].seedSync).toBe('#006EFF');
    expect(normaliseConverters([{ id: 'conv:b', kind: 'generator', seed: '--s', seedSync: 'blue', target: { prefix: '--a' } }])[0].seedSync).toBeUndefined();
    expect(normaliseConverters([{ id: 'conv:c', kind: 'generator', seedColour: '#006eff', seedSync: '#006eff', target: { prefix: '--a' } }])[0].seedSync).toBeUndefined();
  });
});
