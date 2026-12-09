import { describe, it, expect } from 'vitest';
import {
  detectCollections, tagThemeCollections,
  type TokenEntry, type CollectionEntry,
} from '../src/tokenParser';

// VAR-168: one card per (set, scope). A ramp declared in :root and overridden
// under [data-theme="dark"] is two sets sharing a prefix, not one merged ramp.

const DARK = '[data-theme="dark"]';

function step(n: string, value: string, dark?: string): TokenEntry {
  return {
    name: `--blue-${n}`,
    rawValue: value,
    refs: [],
    file: 'tokens.css',
    level: 0,
    type: 'color',
    selector: ':root',
    scopeKind: 'base',
    ...(dark ? {
      otherDecls: [{
        selector: DARK, file: 'tokens.css', rawValue: dark,
        scopeKind: 'theme' as const, theme: 'dark',
      }],
    } : {}),
  };
}

const mapOf = (...tokens: TokenEntry[]) => new Map(tokens.map(t => [t.name, t]));

describe('detectCollections — scope splitting', () => {
  it('leaves a set with no themed override exactly as it was', () => {
    const out = detectCollections(mapOf(step('100', '#eee'), step('200', '#ccc'), step('300', '#aaa')));
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('--blue');
    // No second scope, so no label — an unthemed project looks untouched.
    expect(out[0].scopeLabel).toBeUndefined();
  });

  it('splits a themed ramp into a base card and a themed card', () => {
    const out = detectCollections(mapOf(
      step('100', '#eee', '#111'),
      step('200', '#ccc', '#222'),
      step('300', '#aaa', '#333'),
    ));
    expect(out.map(c => c.id)).toEqual(['--blue', '--blue@dark']);

    const [base, dark] = out;
    expect(base.scopeLabel).toBe(':root');
    expect(dark.scopeLabel).toBe(DARK);
    expect(dark.theme).toBe('dark');
    // Both cards are the same set, which is what a rename acts on.
    expect(dark.prefix).toBe(base.prefix);
  });

  it('gives the themed card that theme’s values, not the base ones', () => {
    const out = detectCollections(mapOf(
      step('100', '#eee', '#111'),
      step('200', '#ccc', '#222'),
      step('300', '#aaa', '#333'),
    ));
    expect(out[0].tokens.map(t => t.rawValue)).toEqual(['#eee', '#ccc', '#aaa']);
    expect(out[1].tokens.map(t => t.rawValue)).toEqual(['#111', '#222', '#333']);
    expect(out[1].tokens.every(t => t.theme === 'dark')).toBe(true);
  });

  it('shows a partial override as a partial card rather than hiding it', () => {
    const out = detectCollections(mapOf(
      step('100', '#eee', '#111'),
      step('200', '#ccc'),
      step('300', '#aaa'),
    ));
    expect(out).toHaveLength(2);
    expect(out[1].tokens.map(t => t.name)).toEqual(['--blue-100']);
  });

  it('keeps the member names identical across cards, so edges still resolve', () => {
    const out = detectCollections(mapOf(
      step('100', '#eee', '#111'),
      step('200', '#ccc', '#222'),
      step('300', '#aaa', '#333'),
    ));
    expect(out[1].tokens.map(t => t.name)).toEqual(out[0].tokens.map(t => t.name));
  });

  it('re-reads references out of the themed value', () => {
    const tokens = mapOf(
      step('100', '#eee', 'var(--ink-900)'),
      step('200', '#ccc', '#222'),
      step('300', '#aaa', '#333'),
    );
    const themed = detectCollections(tokens)[1];
    expect(themed.tokens[0].refs).toEqual(['--ink-900']);
    // The base row keeps its own (empty) refs.
    expect(detectCollections(tokens)[0].tokens[0].refs).toEqual([]);
  });

  it('makes a card per theme when there are several', () => {
    const multi = (n: string, base: string): TokenEntry => ({
      ...step(n, base),
      otherDecls: [
        { selector: DARK, file: 'tokens.css', rawValue: '#111', scopeKind: 'theme', theme: 'dark' },
        { selector: '.theme-brand', file: 'brand.css', rawValue: '#b00', scopeKind: 'theme', theme: 'brand' },
      ],
    });
    const out = detectCollections(mapOf(multi('100', '#eee'), multi('200', '#ccc'), multi('300', '#aaa')));
    expect(out.map(c => c.id)).toEqual(['--blue', '--blue@dark', '--blue@brand']);
    expect(out[2].file).toBe('brand.css');
  });

  it('ignores conditional overrides — a breakpoint is not a theme', () => {
    const withBreakpoint: TokenEntry = {
      ...step('100', '#eee'),
      otherDecls: [{
        selector: '@media (min-width: 768px) :root', file: 'tokens.css',
        rawValue: '#fff', scopeKind: 'conditional',
      }],
    };
    const out = detectCollections(mapOf(withBreakpoint, step('200', '#ccc'), step('300', '#aaa')));
    expect(out).toHaveLength(1);
  });
});

describe('tagThemeCollections — JSON mode parity', () => {
  const base = (): CollectionEntry[] => ([{
    id: '--blue', prefix: '--blue', label: 'blue',
    tokens: [], type: 'color', level: 0, file: 'blue.json',
  }]);

  it('keeps the bare prefix as the base theme’s id', () => {
    const [card] = tagThemeCollections(base(), 'light', { isBase: true, multiTheme: true });
    expect(card.id).toBe('--blue');
    expect(card.theme).toBe('light');
    expect(card.scopeLabel).toBe('light');
  });

  it('carries the theme in a non-base id, matching CSS mode’s shape', () => {
    const [card] = tagThemeCollections(base(), 'dark', { isBase: false, multiTheme: true });
    expect(card.id).toBe('--blue@dark');
    // Same prefix, so a rename still acts on the set as a whole.
    expect(card.prefix).toBe('--blue');
  });

  it('labels nothing when the project has a single theme', () => {
    const [card] = tagThemeCollections(base(), 'light', { isBase: true, multiTheme: false });
    expect(card.scopeLabel).toBeUndefined();
    expect(card.scope).toBeUndefined();
  });
});
