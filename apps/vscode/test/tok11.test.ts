import { describe, it, expect } from 'vitest';
import { resolveLevel, computeLevels, type TokenEntry } from '../src/tokenParser';

function makeMap(entries: Array<[string, string[]]>): Map<string, TokenEntry> {
  const map = new Map<string, TokenEntry>();
  for (const [name, refs] of entries) {
    map.set(name, { name, rawValue: refs[0] ? `var(${refs[0]})` : '#fff', refs, file: 'test.css', level: 0 });
  }
  return map;
}

describe('resolveLevel', () => {
  it('returns 0 for a token with no refs', () => {
    const map = makeMap([['--a', []]]);
    const visiting = new Set<string>();
    const memo     = new Map<string, number>();
    expect(resolveLevel('--a', map, visiting, memo)).toBe(0);
  });

  it('returns 0 for a ref to an unknown token', () => {
    const map = makeMap([['--a', ['--unknown']]]);
    const visiting = new Set<string>();
    const memo     = new Map<string, number>();
    expect(resolveLevel('--a', map, visiting, memo)).toBe(1); // unknown → 0, a → 1
    // Actually unknown resolves to 0, so a = max(0)+1 = 1
  });

  it('2-tier: level 1 for direct ref to primitive', () => {
    const map = makeMap([['--prim', []], ['--sem', ['--prim']]]);
    const visiting = new Set<string>();
    const memo     = new Map<string, number>();
    expect(resolveLevel('--sem', map, visiting, memo)).toBe(1);
  });

  it('3-tier: assigns levels 0, 1, 2', () => {
    const map = makeMap([
      ['--prim',  []],
      ['--sem',   ['--prim']],
      ['--comp',  ['--sem']],
    ]);
    computeLevels(map);
    expect(map.get('--prim')!.level).toBe(0);
    expect(map.get('--sem')!.level).toBe(1);
    expect(map.get('--comp')!.level).toBe(2);
  });

  it('4-tier: assigns levels 0, 1, 2, 3', () => {
    const map = makeMap([
      ['--base',    []],
      ['--prim',    ['--base']],
      ['--sem',     ['--prim']],
      ['--comp',    ['--sem']],
    ]);
    computeLevels(map);
    expect(map.get('--base')!.level).toBe(0);
    expect(map.get('--prim')!.level).toBe(1);
    expect(map.get('--sem')!.level).toBe(2);
    expect(map.get('--comp')!.level).toBe(3);
  });

  it('cycle: does not hang; assigns finite levels', () => {
    const map = makeMap([
      ['--a', ['--b']],
      ['--b', ['--a']],
    ]);
    // Must complete without infinite loop
    computeLevels(map);
    expect(typeof map.get('--a')!.level).toBe('number');
    expect(typeof map.get('--b')!.level).toBe('number');
    expect(isFinite(map.get('--a')!.level)).toBe(true);
    expect(isFinite(map.get('--b')!.level)).toBe(true);
  });

  it('cycle: non-cyclic tokens in same map are unaffected', () => {
    const map = makeMap([
      ['--a',      ['--b']],
      ['--b',      ['--a']],
      ['--normal', []],
      ['--ref',    ['--normal']],
    ]);
    computeLevels(map);
    expect(map.get('--normal')!.level).toBe(0);
    expect(map.get('--ref')!.level).toBe(1);
  });
});

describe('computeLevels – CSS fixtures', () => {
  // These tests construct token maps directly (no CSS file I/O) to match the
  // fixture files in test/fixtures/.

  it('2tier fixture: max level is 1', () => {
    const map = makeMap([
      ['--color-blue',     []],
      ['--color-white',    []],
      ['--space-4',        []],
      ['--brand-primary',  ['--color-blue']],
      ['--text-on-primary',['--color-white']],
      ['--gap-sm',         ['--space-4']],
    ]);
    computeLevels(map);
    const levels = Array.from(map.values()).map(t => t.level);
    expect(Math.max(...levels)).toBe(1);
  });

  it('3tier fixture: max level is 2', () => {
    const map = makeMap([
      ['--color-blue',  []],
      ['--space-4',     []],
      ['--brand-primary',['--color-blue']],
      ['--gap-sm',       ['--space-4']],
      ['--btn-bg',       ['--brand-primary']],
      ['--btn-padding',  ['--gap-sm']],
    ]);
    computeLevels(map);
    const levels = Array.from(map.values()).map(t => t.level);
    expect(Math.max(...levels)).toBe(2);
  });

  it('4tier fixture: max level is 3', () => {
    const map = makeMap([
      ['--base-hue',     []],
      ['--color-primary',['--base-hue']],
      ['--token-action', ['--color-primary']],
      ['--btn-bg',       ['--token-action']],
    ]);
    computeLevels(map);
    expect(map.get('--base-hue')!.level).toBe(0);
    expect(map.get('--color-primary')!.level).toBe(1);
    expect(map.get('--token-action')!.level).toBe(2);
    expect(map.get('--btn-bg')!.level).toBe(3);
  });
});
