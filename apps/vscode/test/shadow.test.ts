import { describe, it, expect } from 'vitest';
import {
  formatShadow, parseShadow, parseShadowPartRole, refOf, shadowPartRole, shadowToDtcg,
  splitTopLevel, withShadowField,
} from '../src/lib/shadow';
import { computeTypes, type TokenEntry } from '../src/tokenParser';

describe('splitTopLevel', () => {
  it('keeps function arguments together', () => {
    expect(splitTopLevel('0 1px rgba(0, 0, 0, .2), 0 2px red', ',')).toEqual(['0 1px rgba(0, 0, 0, .2)', '0 2px red']);
    expect(splitTopLevel('0 1px rgba(0, 0, 0, .2)', 'space')).toEqual(['0', '1px', 'rgba(0, 0, 0, .2)']);
  });
});

describe('parseShadow', () => {
  it('reads a layer with a referenced colour', () => {
    expect(parseShadow('0px 10px 15px -3px var(--shadow-color)')).toEqual([
      { inset: false, offsetX: '0px', offsetY: '10px', blur: '15px', spread: '-3px', color: 'var(--shadow-color)' },
    ]);
  });

  it('reads inset and several layers', () => {
    const layers = parseShadow('inset 0px -2px 4px 0px rgba(0,0,0,0.17), 0 6px 10px 4px #0002');
    expect(layers).toHaveLength(2);
    expect(layers![0]).toMatchObject({ inset: true, offsetY: '-2px', color: 'rgba(0,0,0,0.17)' });
    expect(layers![1]).toMatchObject({ inset: false, offsetX: '0', spread: '4px', color: '#0002' });
  });

  it('accepts the colour first', () => {
    expect(parseShadow('red 2px 4px')![0]).toMatchObject({ color: 'red', offsetX: '2px', offsetY: '4px', blur: undefined });
  });

  it('reads references in length positions', () => {
    expect(parseShadow('0 var(--y) var(--blur) var(--ink)')![0])
      .toMatchObject({ offsetY: 'var(--y)', blur: 'var(--blur)', color: 'var(--ink)' });
  });

  it('is null for things that are not shadows', () => {
    for (const v of ['none', '', 'var(--shadow-md)', '12px', 'solid 1px red', '1px 2px 3px 4px 5px']) {
      expect(parseShadow(v)).toBeNull();
    }
  });
});

describe('formatShadow', () => {
  it('round-trips what the author wrote', () => {
    for (const v of [
      '0px 10px 15px -3px var(--shadow-color)',
      'inset 0px -2px 4px 0px rgba(0,0,0,0.17)',
      '0px 2px 3px 0px rgba(0,0,0,0.3), 0px 6px 10px 4px rgba(0,0,0,0.15)',
      '2px 4px red',
    ]) {
      expect(formatShadow(parseShadow(v)!)).toBe(v);
    }
  });

  it('writes blur as 0 when only spread is set', () => {
    const layers = withShadowField(parseShadow('2px 4px red')!, 0, 'spread', '1px');
    expect(formatShadow(layers)).toBe('2px 4px 0 1px red');
  });
});

describe('withShadowField / part roles', () => {
  it('replaces one parameter of one layer', () => {
    const layers = parseShadow('0 1px 2px red, 0 3px 4px blue')!;
    expect(formatShadow(withShadowField(layers, 1, 'color', 'var(--ink)'))).toBe('0 1px 2px red, 0 3px 4px var(--ink)');
    expect(formatShadow(withShadowField(layers, 0, 'inset', 'true'))).toBe('inset 0 1px 2px red, 0 3px 4px blue');
  });

  it('names parts by layer and field, and reads them back', () => {
    expect(shadowPartRole(0, 'blur')).toBe('blur');
    expect(shadowPartRole(2, 'color')).toBe('2.color');
    expect(parseShadowPartRole('2.color')).toEqual({ layer: 2, field: 'color' });
    expect(parseShadowPartRole('offsetX')).toEqual({ layer: 0, field: 'offsetX' });
    expect(parseShadowPartRole('nope')).toBeNull();
  });

  it('finds the token a parameter points at', () => {
    expect(refOf('var(--shadow-color)')).toBe('--shadow-color');
    expect(refOf('10px')).toBeUndefined();
  });
});

describe('shadowToDtcg', () => {
  const alias = (name: string) => (name === '--shadow-color' ? '{shadow.color}' : undefined);

  it('writes one object with aliases and DTCG dimensions', () => {
    expect(shadowToDtcg(parseShadow('0 10px 15px -3px var(--shadow-color)')!, alias)).toEqual({
      color: '{shadow.color}', offsetX: '0px', offsetY: '10px', blur: '15px', spread: '-3px',
    });
  });

  it('writes an array for several layers and keeps inset', () => {
    const v = shadowToDtcg(parseShadow('inset 0 1px red, 0 2px 3px blue')!, alias) as object[];
    expect(v).toHaveLength(2);
    expect(v[0]).toEqual({ color: 'red', offsetX: '0px', offsetY: '1px', blur: '0px', spread: '0px', inset: true });
  });

  it('keeps a var() it cannot resolve', () => {
    expect(shadowToDtcg(parseShadow('0 1px var(--unknown-color)')!, alias)).toMatchObject({ color: 'var(--unknown-color)' });
  });
});

// ── Typing through references (computeTypes) ────────────────────────────────


describe('computeTypes keeps a composite a composite (VAR-160)', () => {
  const entry = (name: string, rawValue: string, dtcgType: string, refs: string[] = []): TokenEntry =>
    ({ name, rawValue, refs, file: 'a.css', level: 0, dtcgType } as TokenEntry);

  it('does not re-type a shadow as the colour it references', () => {
    const map = new Map([
      ['--shadow-color', entry('--shadow-color', '#0002', 'color')],
      ['--card-2', entry('--card-2', '0px 10px 15px -3px var(--shadow-color)', 'shadow', ['--shadow-color'])],
    ]);
    computeTypes(map);
    expect(map.get('--card-2')!.dtcgType).toBe('shadow');
  });

  it('still types an alias of a shadow as a shadow', () => {
    const map = new Map([
      ['--shadow-color', entry('--shadow-color', '#0002', 'color')],
      ['--card-2', entry('--card-2', '0px 10px 15px -3px var(--shadow-color)', 'shadow', ['--shadow-color'])],
      ['--card-shadow', entry('--card-shadow', 'var(--card-2)', 'string', ['--card-2'])],
    ]);
    computeTypes(map);
    expect(map.get('--card-shadow')!.dtcgType).toBe('shadow');
  });
});
