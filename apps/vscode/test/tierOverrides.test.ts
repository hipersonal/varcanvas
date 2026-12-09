import { describe, it, expect } from 'vitest';
import { mergeTierOverrides } from '../src/lib/tierOverrides';

describe('mergeTierOverrides', () => {
  it('carries the panel\'s pins, which is how the canvas knows a token was placed by hand', () => {
    expect(mergeTierOverrides({}, new Map([['--shadow-toolbar', 1]]))).toEqual({ '--shadow-toolbar': 1 });
  });

  it('lets the panel win over a file\'s override', () => {
    expect(mergeTierOverrides({ '--a': 0, '--b': 2 }, new Map([['--a', 3]]))).toEqual({ '--a': 3, '--b': 2 });
  });

  it('keeps the file\'s overrides when the panel has none, and tolerates there being no file layer', () => {
    expect(mergeTierOverrides({ '--a': 1 }, new Map())).toEqual({ '--a': 1 });
    expect(mergeTierOverrides(undefined, new Map())).toEqual({});
  });

  it('does not mutate its inputs', () => {
    const files = { '--a': 0 };
    mergeTierOverrides(files, new Map([['--b', 1]]));
    expect(files).toEqual({ '--a': 0 });
  });
});

import { applyOverridesToSet } from '../src/lib/tierOverrides';

describe('applyOverridesToSet', () => {
  const set = {
    id: '--space', level: 0,
    tokens: [{ name: '--space-1', level: 0 }, { name: '--space-2', level: 0 }],
  };

  it('moves the card with its members when the whole set is pinned', () => {
    const out = applyOverridesToSet(set, { '--space-1': 1, '--space-2': 1 });
    expect(out.level).toBe(1);
    expect(out.tokens.map(t => t.level)).toEqual([1, 1]);
  });

  it('sits at the lowest member level when only some are pinned', () => {
    expect(applyOverridesToSet(set, { '--space-2': 2 }).level).toBe(0);
    expect(applyOverridesToSet({ ...set, level: 1, tokens: set.tokens.map(t => ({ ...t, level: 1 })) }, { '--space-2': 2 }).level).toBe(1);
  });

  it('hands back the same set when nothing in it is pinned', () => {
    expect(applyOverridesToSet(set, { '--other': 1 })).toBe(set);
  });

  it('does not mutate the set', () => {
    applyOverridesToSet(set, { '--space-1': 3 });
    expect(set.tokens[0].level).toBe(0);
  });
});
