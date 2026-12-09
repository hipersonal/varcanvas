// A converter that waits for its sets, and the attaching that completes it.
import { describe, it, expect } from 'vitest';
import {
  addConverter, attachConverterEnd, evaluateConverter, newConverterId, renameSetRefs, sameRef, syncConverters,
  USER_CONVERTER_ID, viewConverters,
  type CardLike, type ConverterState, type SetRef,
} from '../src/lib/converters';
import { normaliseConverters } from '../src/lib/sidecar';
import type { CompareCtx } from '../src/lib/setMapping';

const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'];
const HEX   = ['#e0f2ff', '#bfe3ff', '#93ccff', '#60adff', '#3b8dff', '#1a6dff', '#0a53d6', '#0a3fa8', '#0a2d7a', '#0a1d4d'];
const tok = (name: string, rawValue: string) => ({ name, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]) });
const card = (prefix: string, tokens: CardLike['tokens']): CardLike => ({ id: prefix, prefix, label: prefix.replace(/^--/, ''), tokens });
const ctx: CompareCtx = { follow: () => undefined, colorDistance: (a, b) => (a === b ? 0 : 1) };

const brand = card('--color-brand', STEPS.map((s, i) => tok(`--color-brand-${s}`, HEX[i])));
const dark  = card('--color-dark', STEPS.map((s, i) => tok(`--color-dark-${s}`, `var(--color-brand-${STEPS[9 - i]})`)));
const other = card('--color-other', STEPS.map(s => tok(`--color-other-${s}`, '#000000')));
const cards = [brand, dark, other];
const ref = (c: CardLike): SetRef => ({ prefix: c.prefix });

const none: ConverterState = { converters: [], dismissed: [] };
const made = (state: ConverterState, id: string, ends = {}) => {
  const r = addConverter(state, id, ends);
  if ('refused' in r) { throw new Error(r.refused); }
  return r;
};

describe('a converter with no sets', () => {
  const { state } = made(none, 'conv:aaaa1111');

  it('is added empty, made by hand, and live', () => {
    expect(state.converters).toEqual([
      { id: 'conv:aaaa1111', kind: 'setReversal', params: { mode: 'steps' }, origin: 'user', live: true },
    ]);
  });

  it('waits to be completed instead of counting as missing or broken', () => {
    expect(evaluateConverter(state.converters[0], cards, ctx).status).toBe('incomplete');
    const [view] = viewConverters(state.converters, cards, ctx);
    expect(view).toMatchObject({ status: 'incomplete', open: 'both', detail: '' });
    expect(view.sourceId).toBeUndefined();
    expect(view.targetId).toBeUndefined();
  });

  it('says which end is still open', () => {
    const input = made(none, 'conv:bbbb2222', { source: ref(brand) }).state.converters[0];
    expect(viewConverters([input], cards, ctx)[0]).toMatchObject({ open: 'output', sourceId: '--color-brand', detail: 'color-brand-*' });
    const output = made(none, 'conv:cccc3333', { target: ref(dark) }).state.converters[0];
    expect(viewConverters([output], cards, ctx)[0]).toMatchObject({ open: 'input', targetId: '--color-dark' });
  });

  it('is judged as a reversal once both ends are attached', () => {
    const both = made(none, 'conv:dddd4444', { source: ref(brand), target: ref(dark) }).state.converters[0];
    expect(evaluateConverter(both, cards, ctx).status).toBe('inSync');
  });

  it('is never added twice under one id', () => {
    expect(addConverter(state, 'conv:aaaa1111').state).toBe(state);
  });
});

describe('attachConverterEnd', () => {
  const start = made(none, 'conv:aaaa1111').state;
  const attach = (s: ConverterState, id: string, end: 'source' | 'target', r?: SetRef) => {
    const out = attachConverterEnd(s, id, end, r);
    if ('refused' in out) { throw new Error(out.refused); }
    return out;
  };

  it('fills an end and leaves the other open', () => {
    const { state } = attach(start, 'conv:aaaa1111', 'source', ref(brand));
    expect(state.converters[0].source).toEqual(ref(brand));
    expect(state.converters[0].target).toBeUndefined();
  });

  it('replaces what was attached, like a new link in Blender', () => {
    const a = attach(start, 'conv:aaaa1111', 'source', ref(brand)).state;
    const b = attach(a, 'conv:aaaa1111', 'source', ref(other)).state;
    expect(b.converters[0].source).toEqual(ref(other));
  });

  it('clears an end', () => {
    const a = attach(start, 'conv:aaaa1111', 'target', ref(dark)).state;
    expect(attach(a, 'conv:aaaa1111', 'target', undefined).state.converters[0].target).toBeUndefined();
  });

  it('reports no change when the end is already so', () => {
    const a = attach(start, 'conv:aaaa1111', 'source', ref(brand)).state;
    expect(attach(a, 'conv:aaaa1111', 'source', ref(brand))).toMatchObject({ changed: false, state: a });
    expect(attach(start, 'conv:aaaa1111', 'target', undefined)).toMatchObject({ changed: false, state: start });
  });

  it('refuses a set as both ends of one converter, and an unknown converter', () => {
    const a = attach(start, 'conv:aaaa1111', 'source', ref(brand)).state;
    expect(attachConverterEnd(a, 'conv:aaaa1111', 'target', ref(brand))).toEqual({ refused: 'sameSet' });
    expect(attachConverterEnd(a, 'conv:nope0000', 'target', ref(dark))).toEqual({ refused: 'unknown' });
  });

  it('lets one set feed several converters', () => {
    const two = made(start, 'conv:eeee5555', { source: ref(brand) }).state;
    const both = attach(two, 'conv:aaaa1111', 'source', ref(brand)).state;
    expect(both.converters.map(c => c.source)).toEqual([ref(brand), ref(brand)]);
  });

  describe('an output has one reversal: attaching it takes it from the converter that had it', () => {
    const first  = made(none, 'conv:first000', { source: ref(brand), target: ref(dark) }).state;
    const second = made(first, 'conv:second00', { source: ref(other) }).state;
    const out = attach(second, 'conv:second00', 'target', ref(dark));

    it('gives the output to the new converter', () => {
      expect(out.state.converters.find(c => c.id === 'conv:second00')!.target).toEqual(ref(dark));
    });

    it('leaves the first converter its input and no output', () => {
      const loser = out.state.converters.find(c => c.id === 'conv:first000')!;
      expect(loser.source).toEqual(ref(brand));
      expect(loser.target).toBeUndefined();
      expect(viewConverters([loser], cards, ctx)[0].open).toBe('output');
    });

    it('says who lost it, so an undo can give it back', () => {
      expect(out.displaced).toEqual({ id: 'conv:first000', ref: ref(dark) });
    });

    it('is undone by clearing the new end, then restoring the old one', () => {
      const cleared = attach(out.state, 'conv:second00', 'target', undefined).state;
      const restored = attach(cleared, 'conv:first000', 'target', ref(dark));
      expect(restored.displaced).toBeUndefined();
      expect(restored.state.converters.find(c => c.id === 'conv:first000')!.target).toEqual(ref(dark));
    });
  });

  describe('a drag must never write a file', () => {
    const synced: ConverterState = { dismissed: [], converters: [{
      id: 'rev:--color-dark|', kind: 'setReversal', source: ref(brand), target: ref(dark),
      params: { mode: 'steps' }, origin: 'detected', live: true, sync: 'abc', paused: true,
    }] };

    it('forgets the sync fingerprint and the pause, so it waits to be applied', () => {
      const moved = attach(synced, 'rev:--color-dark|', 'source', ref(other)).state.converters[0];
      expect(moved.sync).toBeUndefined();
      expect(moved.paused).toBeUndefined();
      expect(moved.origin).toBe('user');
    });

    it('is not picked up by the live reconcile (which needs a sync fingerprint)', () => {
      const moved = attach(synced, 'rev:--color-dark|', 'source', ref(other)).state.converters[0];
      expect(moved.live && !moved.paused && moved.sync !== undefined).toBe(false);
    });
  });
});

describe('ids', () => {
  it('are opaque, well formed and unique', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 50; i++) { const id = newConverterId(taken); expect(USER_CONVERTER_ID.test(id)).toBe(true); taken.add(id); }
    expect(taken.size).toBe(50);
  });

  it('do not follow an end when it is attached or a set is renamed', () => {
    const s = made(none, 'conv:aaaa1111', { source: ref(brand), target: ref(dark) }).state;
    const renamed = renameSetRefs(s, '--color-dark', '--color-night');
    expect(renamed.changed).toBe(true);
    expect(renamed.state.converters[0].id).toBe('conv:aaaa1111');
    expect(renamed.state.converters[0].target).toEqual({ prefix: '--color-night' });
  });

  it('still follow a rename for a detected converter, which is named for its output', () => {
    const detected: ConverterState = { dismissed: [], converters: [{
      id: 'rev:--color-dark|', kind: 'setReversal', source: ref(brand), target: ref(dark),
      params: { mode: 'steps' }, origin: 'detected', live: true,
    }] };
    expect(renameSetRefs(detected, '--color-dark', '--color-night').state.converters[0].id).toBe('rev:--color-night|');
  });

  it('survive a rename that touches only an end that is attached', () => {
    const s = made(none, 'conv:aaaa1111', { source: ref(brand) }).state;
    expect(renameSetRefs(s, '--nothing', '--else').changed).toBe(false);
    expect(renameSetRefs(s, '--color-brand', '--color-base').state.converters[0].source).toEqual({ prefix: '--color-base' });
  });
});

describe('detection does not duplicate an output that is already written', () => {
  it('skips a reversal whose output another converter was pointed at by hand', () => {
    const state = made(none, 'conv:aaaa1111', { source: ref(other), target: ref(dark) }).state;
    const synced = syncConverters(state, cards, ctx);
    expect(synced.state.converters.filter(c => sameRef(c.target, ref(dark)))).toHaveLength(1);
  });
});

describe('the sidecar', () => {
  it('keeps a converter with no ends, or one, and drops a malformed end instead of trusting it', () => {
    const out = normaliseConverters([
      { id: 'conv:aaaa1111', kind: 'setReversal' },
      { id: 'conv:bbbb2222', kind: 'setReversal', source: { prefix: '--color-brand' } },
      { id: 'conv:cccc3333', kind: 'setReversal', source: { nope: 1 }, target: { prefix: '--color-dark' } },
    ]);
    expect(out.map(c => c.id)).toEqual(['conv:aaaa1111', 'conv:bbbb2222', 'conv:cccc3333']);
    expect(out[0].source).toBeUndefined();
    expect(out[1]).toMatchObject({ source: { prefix: '--color-brand' } });
    expect(out[2].source).toBeUndefined();
    expect(out[2].target).toEqual({ prefix: '--color-dark' });
  });

  it('round-trips an empty converter', () => {
    const { state } = made(none, 'conv:aaaa1111');
    expect(normaliseConverters(JSON.parse(JSON.stringify(state.converters)))).toEqual(state.converters);
  });
});
