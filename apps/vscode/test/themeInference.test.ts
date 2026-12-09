import { describe, it, expect } from 'vitest';
import {
  classifyScope, inferCssThemes, inferJsonThemes, isDefaultLightGroup, mediaTheme,
  schemeOfName, selectorTheme, stripNegations,
} from '../src/lib/themeInference';
import { declScope, themeOf, type ScopeNode } from '../src/lib/cssScope';

function declIn(...ancestors: ScopeNode[]): { parent?: unknown } {
  let parent: ScopeNode | undefined;
  for (const node of ancestors) { parent = { ...node, parent }; }
  return { parent };
}
const rule   = (selector: string): ScopeNode => ({ type: 'rule', selector });
const atRule = (name: string, params: string): ScopeNode => ({ type: 'atrule', name, params });

describe('schemeOfName', () => {
  it('matches whole words only', () => {
    expect(schemeOfName('dark')).toBe('dark');
    expect(schemeOfName('Night')).toBe('dark');
    expect(schemeOfName('brand-dark')).toBe('dark');
    expect(schemeOfName('light')).toBe('light');
    expect(schemeOfName('day_mode')).toBe('light');
  });
  it('does not guess at the rest', () => {
    expect(schemeOfName('high-contrast')).toBe('other');
    expect(schemeOfName('darkroom')).toBe('other');
    expect(schemeOfName('brand')).toBe('other');
  });
});

describe('stripNegations', () => {
  it('removes :not() clauses, including nested parentheses', () => {
    expect(stripNegations(':root:not([data-theme="light"])')).toBe(':root');
    expect(stripNegations('html:not(.a):not(:is(.b, .c)) .x')).toBe('html .x');
  });
});

describe('selectorTheme — which selectors name a theme', () => {
  it.each([
    ['[data-theme="dark"]',        'dark',  'dark'],
    ["[data-mode='high-contrast']", 'high-contrast', 'other'],
    ['[data-bs-theme="dark"]',     'dark',  'dark'],
    ['[data-color-mode=light]',    'light', 'light'],
    ['.theme-brand',               'brand', 'other'],
    ['.theme-dark',                'dark',  'dark'],
    ['html.dark',                  'dark',  'dark'],
    ['.is-dark',                   'dark',  'dark'],
    ['.dark-theme',                'dark',  'dark'],
    ['.light',                     'light', 'light'],
  ])('%s → %s (%s)', (selector, id, scheme) => {
    expect(selectorTheme(selector)).toMatchObject({ id, scheme });
  });

  it('does not take a component class that merely starts with dark or light', () => {
    expect(selectorTheme('.dark-mode')).toBeUndefined();
    expect(selectorTheme('.dark-card')).toBeUndefined();
    expect(selectorTheme('.light-bg')).toBeUndefined();
    expect(selectorTheme('.sidebar-dark')).toBeUndefined();
  });

  it('does not take the theme a :not() excludes', () => {
    expect(selectorTheme(':root:not([data-theme="light"])')).toBeUndefined();
  });

  it('records what it saw', () => {
    expect(selectorTheme('[data-theme="dark"]')?.evidence).toEqual(['selector [data-theme="dark"]']);
  });
});

describe('mediaTheme — prefers-color-scheme and friends', () => {
  it('reads the scheme', () => {
    expect(mediaTheme('@media (prefers-color-scheme: dark)')).toMatchObject({ id: 'dark', scheme: 'dark' });
    expect(mediaTheme('@media (prefers-color-scheme: light)')).toMatchObject({ id: 'light', scheme: 'light' });
  });

  it('inverts a negated query', () => {
    expect(mediaTheme('@media not (prefers-color-scheme: dark)')).toMatchObject({ id: 'light', scheme: 'light' });
    expect(mediaTheme('@media not (prefers-color-scheme: light)')).toMatchObject({ id: 'dark', scheme: 'dark' });
  });

  it('keeps a combined width query as evidence instead of dropping it', () => {
    const hit = mediaTheme('@media (prefers-color-scheme: dark) and (min-width: 768px)');
    expect(hit).toMatchObject({ id: 'dark', scheme: 'dark' });
    expect(hit?.evidence.join(' ')).toContain('min-width: 768px');
  });

  it('names forced and inverted colours as themes that are neither light nor dark', () => {
    expect(mediaTheme('@media (forced-colors: active)')).toMatchObject({ id: 'forced-colors', scheme: 'other' });
    expect(mediaTheme('@media (inverted-colors: inverted)')).toMatchObject({ id: 'inverted-colors', scheme: 'other' });
  });

  it('ignores a circumstance', () => {
    expect(mediaTheme('@media (min-width: 768px)')).toBeUndefined();
    expect(mediaTheme('@media print')).toBeUndefined();
  });
});

describe('isDefaultLightGroup', () => {
  it('recognises the default scheme written twice', () => {
    expect(isDefaultLightGroup(':root, [data-theme="light"]')).toBe(true);
    expect(isDefaultLightGroup('html, .light')).toBe(true);
  });
  it('does not swallow a group that also names a dark theme', () => {
    expect(isDefaultLightGroup(':root, [data-theme="dark"]')).toBe(false);
  });
  it('needs a base selector — a lone light theme is still a theme', () => {
    expect(isDefaultLightGroup('[data-theme="light"]')).toBe(false);
    expect(isDefaultLightGroup('[data-theme="light"], .light')).toBe(false);
  });
});

describe('classifyScope', () => {
  it('names a dark block under a media query even when the selector excludes light', () => {
    // The common "dark unless the user forced light" pattern. It used to be
    // named "light" because the attribute inside :not() was read as the theme.
    expect(classifyScope({
      selectors: [':root:not([data-theme="light"])'],
      atRules:   ['@media (prefers-color-scheme: dark)'],
    })).toMatchObject({ id: 'dark', scheme: 'dark' });
  });

  it('prefers the author\'s selector over a media query', () => {
    expect(classifyScope({ selectors: ['.theme-brand'], atRules: ['@media (prefers-color-scheme: dark)'] }))
      .toMatchObject({ id: 'brand' });
  });

  it('is undefined for a base or conditional scope', () => {
    expect(classifyScope({ selectors: [':root'], atRules: [] })).toBeUndefined();
    expect(classifyScope({ selectors: [':root'], atRules: ['@media (min-width: 768px)'] })).toBeUndefined();
  });
});

describe('declScope with the new inference', () => {
  it('keeps :root, [data-theme="light"] as the base', () => {
    const scope = declScope(declIn(rule(':root, [data-theme="light"]')));
    expect(scope.kind).toBe('base');
    expect(scope.theme).toBeUndefined();
  });

  it('still treats :root, [data-theme="dark"] as a theme', () => {
    expect(declScope(declIn(rule(':root, [data-theme="dark"]'))).kind).toBe('theme');
  });

  it('no longer takes .dark-mode or .light-bg for a theme', () => {
    expect(declScope(declIn(rule('.dark-mode'))).kind).toBe('conditional');
    expect(declScope(declIn(rule('.light-bg'))).kind).toBe('conditional');
  });

  it('names an excluded-light dark block "dark"', () => {
    const scope = declScope(declIn(atRule('media', '(prefers-color-scheme: dark)'), rule(':root:not([data-theme="light"])')));
    expect(scope.kind).toBe('theme');
    expect(scope.theme).toBe('dark');
  });

  it('calls a negated dark query light', () => {
    const scope = declScope(declIn(atRule('media', 'not (prefers-color-scheme: dark)'), rule(':root')));
    expect(scope.kind).toBe('theme');
    expect(scope.theme).toBe('light');
  });

  it('reads the newer attribute spellings', () => {
    expect(declScope(declIn(rule('[data-bs-theme="dark"]'))).theme).toBe('dark');
    expect(declScope(declIn(rule('.is-dark'))).theme).toBe('dark');
  });

  it('keeps the theme when the media query also has a width', () => {
    const scope = declScope(declIn(atRule('media', '(prefers-color-scheme: dark) and (min-width: 768px)'), rule(':root')));
    expect(scope.kind).toBe('theme');
    expect(scope.theme).toBe('dark');
  });

  it('themeOf still answers with the name', () => {
    expect(themeOf({ selectors: ['[data-theme="dark"]'], atRules: [] })).toBe('dark');
  });
});

describe('inferJsonThemes', () => {
  it('judges the real design-system builds', () => {
    const out = inferJsonThemes([
      { id: 'light', selector: ':root',                destination: 'light.css' },
      { id: 'dark',  selector: '[data-theme="dark"]',   destination: 'dark.css'  },
    ]);
    expect(out[0]).toMatchObject({ id: 'light', scheme: 'light', isDefault: true });
    expect(out[1]).toMatchObject({ id: 'dark', scheme: 'dark', isDefault: false, confidence: 'declared' });
    expect(out[1].evidence[0]).toContain('data-theme');
  });

  it('falls back to the build name, then the destination file', () => {
    const out = inferJsonThemes([
      { id: 'base' },
      { id: 'night' },
      { id: 'build2', destination: 'build/theme.dark.css' },
    ]);
    expect(out[1]).toMatchObject({ scheme: 'dark', confidence: 'inferred' });
    expect(out[2]).toMatchObject({ scheme: 'dark', confidence: 'inferred' });
  });

  it('makes the build that writes the base selector the default, wherever it sits', () => {
    const out = inferJsonThemes([
      { id: 'dark',  selector: '[data-theme="dark"]' },
      { id: 'light', selector: ':root' },
    ]);
    expect(out.map(o => o.isDefault)).toEqual([false, true]);
  });

  it('takes the first build as the weak default when nothing says otherwise', () => {
    const out = inferJsonThemes([{ id: 'one' }, { id: 'two' }]);
    expect(out[0]).toMatchObject({ isDefault: true, scheme: 'light', confidence: 'weak' });
    expect(out[1]).toMatchObject({ isDefault: false, scheme: 'other' });
  });

  it('does not call a default light when another build already is', () => {
    const out = inferJsonThemes([{ id: 'one' }, { id: 'light' }]);
    expect(out[0].scheme).toBe('other');
  });

  it('is empty for no builds', () => {
    expect(inferJsonThemes([])).toEqual([]);
  });
});

describe('inferCssThemes', () => {
  const dark = { id: 'dark', scheme: 'dark' as const, evidence: ['selector [data-theme="dark"]'] };

  it('adds the default, opposite of the one scheme the themes cover', () => {
    const { themeInfo, defaultTheme } = inferCssThemes([dark], true);
    expect(defaultTheme).toBe('light');
    expect(themeInfo.map(t => t.id)).toEqual(['light', 'dark']);
    expect(themeInfo[0]).toMatchObject({ isDefault: true, scheme: 'light', confidence: 'inferred' });
  });

  it('makes the default dark when the only theme is an explicit light one', () => {
    const { defaultTheme } = inferCssThemes([{ id: 'light', scheme: 'light', evidence: [] }], true);
    expect(defaultTheme).toBe('dark');
  });

  it('calls the default "default" when a theme already has its scheme name', () => {
    const themes = [dark, { id: 'light', scheme: 'light' as const, evidence: [] }];
    const { defaultTheme, themeInfo } = inferCssThemes(themes, true);
    expect(defaultTheme).toBe('default');
    expect(themeInfo[0].confidence).toBe('weak');
  });

  it('adds no default for a project with no base declarations or no themes', () => {
    expect(inferCssThemes([dark], false).defaultTheme).toBeUndefined();
    expect(inferCssThemes([], true)).toEqual({ themeInfo: [] });
  });
});

// ── Graph shape ──────────────────────────────────────────────────────────────

import { describeCssThemes, detectCollections, scopeHash, type TokenEntry } from '../src/tokenParser';

const entry = (name: string, over: Partial<TokenEntry> = {}): TokenEntry => ({
  name, rawValue: '#000', refs: [], file: 'tokens.css', level: 0,
  selector: ':root', scopeKind: 'base', ...over,
});
const darkDecl = (selector: string, rawValue = '#fff') => ({
  selector, file: 'tokens.css', rawValue, scopeKind: 'theme' as const, theme: 'dark',
});

describe('describeCssThemes — the same shape JSON mode reports', () => {
  it('lists the default first and judges each theme', () => {
    const map = new Map([
      ['--a', entry('--a', { otherDecls: [darkDecl('[data-theme="dark"]')] })],
    ]);
    const out = describeCssThemes(map);
    expect(out.themes).toEqual(['light', 'dark']);
    expect(out.defaultTheme).toBe('light');
    expect(out.themeInfo.map(t => [t.id, t.scheme, t.isDefault])).toEqual([
      ['light', 'light', true], ['dark', 'dark', false],
    ]);
    expect(out.themeInfo[1].evidence).toEqual(['declared in [data-theme="dark"]']);
  });

  it('leaves an unthemed project alone', () => {
    const out = describeCssThemes(new Map([['--a', entry('--a')]]));
    expect(out).toEqual({ themes: [], themeInfo: [] });
  });

  it('adds no default when nothing is declared on the base', () => {
    const only = entry('--a', { selector: '[data-theme="dark"]', scopeKind: 'theme', theme: 'dark' });
    const out = describeCssThemes(new Map([['--a', only]]));
    expect(out.defaultTheme).toBeUndefined();
    expect(out.themes).toEqual(['dark']);
  });
});

describe('detectCollections — card ids for two scopes of one theme', () => {
  const steps = ['50', '500', '900'];
  const members = new Map(steps.map(s => [`--c-${s}`, entry(`--c-${s}`, {
    otherDecls: [
      darkDecl('[data-theme="dark"]', 'red'),
      { ...darkDecl('@media (prefers-color-scheme: dark) :root', 'blue') },
    ],
  })]));

  it('keeps the two cards apart', () => {
    const ids = detectCollections(members).map(c => c.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toBe('--c');
    expect(ids[1]).toMatch(/^--c@dark#\w+$/);
    expect(ids[2]).toMatch(/^--c@dark#\w+$/);
  });

  it('leaves the id plain when there is no collision', () => {
    const one = new Map(steps.map(s => [`--c-${s}`, entry(`--c-${s}`, { otherDecls: [darkDecl('[data-theme="dark"]')] })]));
    expect(detectCollections(one).map(c => c.id)).toEqual(['--c', '--c@dark']);
  });

  it('hashes a scope the same way every time', () => {
    expect(scopeHash('[data-theme="dark"]')).toBe(scopeHash('[data-theme="dark"]'));
    expect(scopeHash('[data-theme="dark"]')).not.toBe(scopeHash('.dark'));
  });
});

// ── The project's own build ──────────────────────────────────────────────────

import * as fs from 'fs';
import * as path from 'path';
import { scanSdConfig } from '../src/lib/sdConfigScan';

describe('inferJsonThemes — design-system/build-tokens.mjs', () => {
  const configPath = path.resolve(__dirname, '../../../design-system/build-tokens.mjs');
  const builds = scanSdConfig(fs.readFileSync(configPath, 'utf8'), path.dirname(configPath));
  const themes = inferJsonThemes(builds);

  it('reads light as the default scheme and dark as the dark one', () => {
    expect(themes.map(t => [t.id, t.scheme, t.isDefault])).toEqual([
      ['light', 'light', true],
      ['dark',  'dark',  false],
    ]);
  });

  it('says why', () => {
    expect(themes[0].evidence.join(' ')).toContain(':root');
    expect(themes[1].evidence.join(' ')).toContain('data-theme');
    expect(themes[1].confidence).toBe('declared');
  });
});
