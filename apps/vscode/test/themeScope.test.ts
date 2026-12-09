import { describe, it, expect } from 'vitest';
import { declScope, themeOf, type ScopeNode } from '../src/lib/cssScope';
import { setDeclValues, scanDecls } from '../src/lib/writeback';
import { collectThemes, type TokenEntry } from '../src/tokenParser';

function declIn(...ancestors: ScopeNode[]): { parent?: unknown } {
  let parent: ScopeNode | undefined;
  for (const node of ancestors) { parent = { ...node, parent }; }
  return { parent };
}
const rule   = (selector: string): ScopeNode => ({ type: 'rule', selector });
const atRule = (name: string, params: string): ScopeNode => ({ type: 'atrule', name, params });

describe('themeOf — naming the theme a declaration belongs to', () => {
  it('reads the name out of a data attribute', () => {
    expect(themeOf({ selectors: ['[data-theme="dark"]'], atRules: [] })).toBe('dark');
    expect(themeOf({ selectors: ["[data-mode='high-contrast']"], atRules: [] })).toBe('high-contrast');
  });

  it('reads a theme class', () => {
    expect(themeOf({ selectors: ['.theme-brand'], atRules: [] })).toBe('brand');
    expect(themeOf({ selectors: ['html.dark'], atRules: [] })).toBe('dark');
  });

  it('reads a colour-scheme query', () => {
    expect(themeOf({ selectors: [], atRules: ['@media (prefers-color-scheme: dark)'] })).toBe('dark');
    expect(themeOf({ selectors: [], atRules: ['@media (forced-colors: active)'] })).toBe('forced-colors');
  });

  it('names nothing for a scope that is not a theme', () => {
    expect(themeOf({ selectors: [':root'], atRules: [] })).toBeUndefined();
    expect(themeOf({ selectors: [':root'], atRules: ['@media (min-width: 768px)'] })).toBeUndefined();
  });
});

describe('declScope carries the theme', () => {
  it('names the theme on a themed scope', () => {
    const scope = declScope(declIn(rule('[data-theme="dark"]')));
    expect(scope.kind).toBe('theme');
    expect(scope.theme).toBe('dark');
  });

  it('leaves base and conditional scopes unnamed', () => {
    expect(declScope(declIn(rule(':root'))).theme).toBeUndefined();
    expect(declScope(declIn(atRule('media', '(min-width: 768px)'), rule(':root'))).theme).toBeUndefined();
  });
});

describe('collectThemes', () => {
  const entry = (over: Partial<TokenEntry>): TokenEntry => ({
    name: '--x', rawValue: '#fff', refs: [], file: 'a.css', level: 0, ...over,
  });

  it('gathers themes from the rows and their other declarations, first seen first', () => {
    const map = new Map<string, TokenEntry>([
      ['--a', entry({ name: '--a', otherDecls: [
        { selector: '[data-theme="dark"]', file: 'a.css', rawValue: '#000', scopeKind: 'theme', theme: 'dark' },
      ] })],
      ['--b', entry({ name: '--b', theme: 'brand' })],
    ]);
    expect(collectThemes(map)).toEqual(['dark', 'brand']);
  });

  it('lists nothing for a graph with no themed declaration', () => {
    expect(collectThemes(new Map([['--a', entry({})]]))).toEqual([]);
  });

  it('does not repeat a theme declared by many tokens', () => {
    const themed = (name: string) => entry({ name, otherDecls: [
      { selector: '[data-theme="dark"]', file: 'a.css', rawValue: '#000', scopeKind: 'theme', theme: 'dark' },
    ] });
    expect(collectThemes(new Map([['--a', themed('--a')], ['--b', themed('--b')]]))).toEqual(['dark']);
  });
});

// The bug this exists to prevent: a value typed on the light card used to be
// written into the dark block as well, destroying the dark value.
const THEMED = [
  ':root {',
  '  --surface-app: #ffffff;',
  '  --text-body: #111111;',
  '}',
  '[data-theme="dark"] {',
  '  --surface-app: #101418;',
  '}',
  '',
].join('\n');

describe('setDeclValues — scope confinement (VAR-168)', () => {
  it('rewrites only the declaration in the given scope', () => {
    const out = setDeclValues(THEMED, new Map([['--surface-app', '#fafafa']]), ':root');
    expect(out).toContain('  --surface-app: #fafafa;');
    // The dark value is untouched.
    expect(out).toContain('  --surface-app: #101418;');
  });

  it('can target the themed declaration instead', () => {
    const out = setDeclValues(THEMED, new Map([['--surface-app', '#000000']]), '[data-theme="dark"]');
    const root = out.slice(out.indexOf(':root'), out.indexOf('[data-theme'));
    expect(root).toContain('#ffffff');            // base untouched
    expect(out).toContain('  --surface-app: #000000;');
  });

  it('still rewrites every declaration when no scope is given', () => {
    // Shade regeneration depends on this: it regenerates a whole ramp, themes
    // included, in one pass.
    const out = setDeclValues(THEMED, new Map([['--surface-app', '#cccccc']]));
    expect(out.match(/--surface-app: #cccccc;/g)).toHaveLength(2);
  });

  it('leaves the text alone when the scope holds no such declaration', () => {
    expect(setDeclValues(THEMED, new Map([['--text-body', '#222']]), '[data-theme="dark"]')).toBe(THEMED);
  });

  it('matches the scope the scanner reports, so callers can pass it straight through', () => {
    const dark = scanDecls(THEMED).find(d => d.scope.includes('data-theme'))!;
    const out  = setDeclValues(THEMED, new Map([['--surface-app', '#0b0b0b']]), dark.scope);
    expect(out).toContain('#0b0b0b');
    expect(out).toContain('#ffffff');
  });
});
