import { describe, it, expect } from 'vitest';
import { resolveThemedTokens } from '../src/lib/themedGraph';
import type { TokenEntry } from '../src/tokenParser';

const STEPS = ['50', '100', '200', '300'];
const tok = (name: string, rawValue: string, theme: string): TokenEntry => ({
  name, rawValue, theme, file: 'f', level: 0, type: 'color', dtcgType: 'color',
  refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]),
});

// light declares the brand ramp and a semantic ramp over it; dark overrides only the semantic ramp.
const light = [
  ...STEPS.map(s => tok(`--brand-${s}`, '#123456', 'light')),
  ...STEPS.map(s => tok(`--surface-${s}`, `var(--brand-${s})`, 'light')),
];
const dark = STEPS.map((s, i) => tok(`--surface-${s}`, `var(--brand-${STEPS[STEPS.length - 1 - i]})`, 'dark'));
const byTheme = new Map([['light', light], ['dark', dark]]);

describe('resolveThemedTokens', () => {
  const { tokens, collections } = resolveThemedTokens(byTheme, 'light');

  it('keeps only each theme\'s own declarations as rows, never the inherited ones', () => {
    expect(tokens.filter(t => t.theme === 'dark').map(t => t.name)).toEqual(STEPS.map(s => `--surface-${s}`));
    expect(tokens.filter(t => t.theme === 'light')).toHaveLength(8);
  });

  it('resolves a themed token\'s level against the base theme\'s tokens, so a dark override is not a primitive', () => {
    const darkRow = tokens.find(t => t.theme === 'dark' && t.name === '--surface-50')!;
    expect(darkRow.level).toBe(1);
    expect(tokens.find(t => t.theme === 'light' && t.name === '--brand-50')!.level).toBe(0);
  });

  it('draws one card per (set, theme), the base card keeping the plain id', () => {
    const ids = collections.map(c => c.id).sort();
    expect(ids).toEqual(['--brand', '--surface', '--surface@dark']);
    const darkCard = collections.find(c => c.id === '--surface@dark')!;
    expect(darkCard).toMatchObject({ theme: 'dark', scope: 'dark', scopeLabel: 'dark' });
    expect(collections.find(c => c.id === '--surface')).toMatchObject({ theme: 'light', scopeLabel: 'light' });
  });

  it('adds no scope labels when there is a single theme', () => {
    const only = resolveThemedTokens(new Map([['light', light]]), 'light');
    expect(only.collections.every(c => c.scopeLabel === undefined)).toBe(true);
    expect(only.collections.map(c => c.id).sort()).toEqual(['--brand', '--surface']);
  });

  it('copes with a base theme that has no tokens', () => {
    expect(() => resolveThemedTokens(new Map([['dark', dark]]), 'light')).not.toThrow();
  });
});
