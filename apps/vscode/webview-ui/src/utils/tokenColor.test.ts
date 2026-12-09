import { describe, it, expect } from 'vitest';
import { isColor, resolveColor, resolveEntryColor } from './tokenColor';
import type { TokenEntry } from '../types';

const tok = (name: string, rawValue: string): TokenEntry => ({
  name, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]), file: 'a.css', level: 0,
} as TokenEntry);

const map = (...tokens: TokenEntry[]) => new Map(tokens.map(t => [t.name, t]));

describe('colour modifiers', () => {
  const brand = tok('--brand', '#3B82F6');
  const half  = tok('--opacity-50', '0.5');
  const faint = tok('--brand-faint', 'rgb(from var(--brand) r g b / var(--opacity-50))');
  const warm  = tok('--brand-warm', 'rgb(from var(--brand) calc(r + 40) g b)');
  const tokens = map(brand, half, faint, warm, tok('--panel', 'var(--brand-faint)'));

  it('is not a written-out colour', () => {
    expect(isColor(faint.rawValue)).toBe(false);
    expect(isColor('rgb(59 130 246)')).toBe(true);
  });

  it('works out the colour it gives, following its source and its channels through the tokens', () => {
    expect(resolveEntryColor(faint, tokens)).toBe('#3B82F680');
    expect(resolveEntryColor(warm, tokens)).toBe('#6382F6');
  });

  it('gives that colour to a token reading it', () => {
    expect(resolveColor('--panel', tokens)).toBe('#3B82F680');
  });

  it('follows its source live: a changed source gives a changed result', () => {
    expect(resolveEntryColor(faint, map(tok('--brand', '#000000'), half))).toBe('#00000080');
  });

  it('has no colour when its source has none', () => {
    expect(resolveEntryColor(faint, map(half))).toBeUndefined();
  });
});
