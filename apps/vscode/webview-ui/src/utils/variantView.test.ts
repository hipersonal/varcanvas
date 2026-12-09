import { describe, it, expect } from 'vitest';
import { onePerName, projectCollections, projectToken, projectTokens, variantCardId, variantChipsOf, variantKeyOf, withVariantRows } from './variantView';
import type { Variant } from '../../../src/lib/variants';
import type { CollectionEntry, TokenEntry } from '../types';

const token = (over: Partial<TokenEntry> & { name: string }): TokenEntry => ({
  rawValue: '', refs: [], file: 'tokens.css', level: 0, selector: ':root', scopeKind: 'base', ...over,
} as TokenEntry);

const surface = token({
  name: '--surface', rawValue: '#fff',
  otherDecls: [
    { selector: '[data-theme="dark"]', file: 'dark.css', rawValue: '#111', scopeKind: 'theme', theme: 'dark' },
    { selector: '@media (min-width: 768px) :root', file: 'tokens.css', rawValue: '#eee', scopeKind: 'conditional', media: ['(min-width: 768px)'] },
  ],
});
const lightOnly = token({ name: '--radius', rawValue: '4px' });
const darkOnly  = token({ name: '--glow', rawValue: '0 0 4px red', selector: '[data-theme="dark"]', scopeKind: 'theme', theme: 'dark' });

const none = new Set<string>();
const dark = new Set(['theme:dark']);
const light = new Set(['theme:light']);
const tablet = new Set(['media:(min-width: 768px)']);

describe('projectToken', () => {
  it('leaves everything alone with nothing selected', () => {
    expect(projectToken(surface, none, 'light')).toBe(surface);
  });

  it('swaps a token for its declaration in the variant — value, file and scope', () => {
    const p = projectToken(surface, dark, 'light')!;
    expect(p.rawValue).toBe('#111');
    expect(p.file).toBe('dark.css');
    expect(p.selector).toBe('[data-theme="dark"]');
    expect(p.theme).toBe('dark');
  });

  it('keeps the other declarations, including the base one it set aside', () => {
    const p = projectToken(surface, dark, 'light')!;
    expect(p.otherDecls?.map(d => d.rawValue)).toEqual(['#fff', '#eee']);
  });

  it('drops a token the variant does not declare', () => {
    expect(projectToken(lightOnly, dark, 'light')).toBeUndefined();
  });

  it('shows the base declaration in the default scheme', () => {
    expect(projectToken(surface, light, 'light')).toBe(surface);
    expect(projectToken(darkOnly, light, 'light')).toBeUndefined();
  });

  it('reads a breakpoint off the declaration inside it', () => {
    expect(projectToken(surface, tablet, 'light')?.rawValue).toBe('#eee');
    expect(projectToken(lightOnly, tablet, 'light')).toBeUndefined();
  });

  it('re-reads the references of the declaration it chose', () => {
    const aliased = token({
      name: '--bg', rawValue: 'var(--a)', refs: ['--a'],
      otherDecls: [{ selector: '[data-theme="dark"]', file: 'dark.css', rawValue: 'var(--b)', scopeKind: 'theme', theme: 'dark' }],
    });
    expect(projectToken(aliased, dark, 'light')?.refs).toEqual(['--b']);
  });
});

describe('projectTokens', () => {
  it('keeps only what the variant declares', () => {
    const out = projectTokens([surface, lightOnly, darkOnly], dark, 'light');
    expect(out.map(t => t.name)).toEqual(['--surface', '--glow']);
  });

  it('returns the same array with nothing selected', () => {
    const all = [surface, lightOnly];
    expect(projectTokens(all, none, 'light')).toBe(all);
  });

  // A :root token applies in Dark too. When it reads a token Dark overrides, its value
  // changes there, so the Dark view keeps it, marked as inherited.
  describe('keeps the base tokens that read a token the variant overrides', () => {
    const panel = token({ name: '--panel-bg', rawValue: 'var(--surface)', refs: ['--surface'] });
    const card  = token({ name: '--card-bg', rawValue: 'var(--panel-bg)', refs: ['--panel-bg'] });
    const plain = token({ name: '--gap', rawValue: 'var(--radius)', refs: ['--radius'] });

    it('directly, and down a chain', () => {
      const out = projectTokens([surface, lightOnly, panel, card, plain], dark, 'light');
      expect(out.map(t => t.name)).toEqual(['--surface', '--panel-bg', '--card-bg']);
      expect(out.filter(t => t.inheritedIn).map(t => t.name)).toEqual(['--panel-bg', '--card-bg']);
    });

    it('through a set member the variant overrides', () => {
      const darkStep = token({ name: '--brand-500', rawValue: '#0af', theme: 'dark', scopeKind: 'theme', selector: '[data-theme="dark"]' });
      const set = { id: '--brand@dark', prefix: '--brand', label: 'brand', theme: 'dark', tokens: [darkStep] } as CollectionEntry;
      const action = token({ name: '--action', rawValue: 'var(--brand-500)', refs: ['--brand-500'] });
      expect(projectTokens([action], dark, 'light', [set]).map(t => t.name)).toEqual(['--action']);
      expect(projectTokens([action], dark, 'light', []).map(t => t.name)).toEqual([]);
    });

    it('at a breakpoint as well as in a theme', () => {
      expect(projectTokens([surface, panel], tablet, 'light').map(t => t.name)).toEqual(['--surface', '--panel-bg']);
    });

    it('not a token declared in a theme the selection leaves out', () => {
      const lightPanel = { ...panel, theme: 'light', scopeKind: 'theme' as const, selector: '[data-theme="light"]' };
      expect(projectTokens([surface, lightPanel], dark, 'light').map(t => t.name)).toEqual(['--surface']);
    });

    it('without looping on a reference cycle', () => {
      const a = token({ name: '--a', rawValue: 'var(--b)', refs: ['--b'] });
      const b = token({ name: '--b', rawValue: 'var(--a)', refs: ['--a'] });
      expect(projectTokens([a, b], dark, 'light')).toEqual([]);
    });
  });
});

describe('projectCollections', () => {
  const step = (name: string, over: Partial<TokenEntry> = {}) => token({ name, rawValue: '#000', ...over });
  const base: CollectionEntry = {
    id: '--blue', prefix: '--blue', label: 'blue', type: 'color', level: 0, file: 'tokens.css',
    tokens: [step('--blue-100'), step('--blue-200')],
  };
  const darkCard: CollectionEntry = {
    ...base, id: '--blue@dark', theme: 'dark', scope: '[data-theme="dark"]',
    tokens: [step('--blue-100', { theme: 'dark', scopeKind: 'theme', selector: '[data-theme="dark"]' })],
  };

  it('picks the cards drawn for the theme', () => {
    expect(projectCollections([base, darkCard], dark, 'light').map(c => c.id)).toEqual(['--blue@dark']);
    expect(projectCollections([base, darkCard], light, 'light').map(c => c.id)).toEqual(['--blue']);
  });

  it('keeps the members a breakpoint overrides, and drops a card with none', () => {
    const overridden = step('--space-4', {
      otherDecls: [{ selector: '@media (min-width: 768px) :root', file: 'tokens.css', rawValue: '20px', scopeKind: 'conditional', media: ['(min-width: 768px)'] }],
    });
    const space: CollectionEntry = { ...base, id: '--space', prefix: '--space', tokens: [overridden, step('--space-8')] };
    const out = projectCollections([base, space], tablet, 'light');
    expect(out.map(c => c.id)).toEqual(['--space']);
    expect(out[0].tokens.map(t => [t.name, t.rawValue])).toEqual([['--space-4', '20px']]);
  });

  it('returns the same array with nothing selected', () => {
    const all = [base];
    expect(projectCollections(all, none, 'light')).toBe(all);
  });
});

describe('onePerName — every theme at once (JSON)', () => {
  const light = token({ name: '--bg', rawValue: '#fff', theme: 'light' });
  const dark  = token({ name: '--bg', rawValue: '#000', theme: 'dark' });
  const darkOnly = token({ name: '--glow', rawValue: 'red', theme: 'dark' });

  it('shows the default theme for a name every theme declares', () => {
    expect(onePerName([dark, light], 'light')[0]).toMatchObject({ name: '--bg', theme: 'light', rawValue: '#fff' });
    expect(onePerName([light, dark], 'light')).toHaveLength(1);
  });

  it('carries the other themes along as that row\'s other declarations, so they can be drawn beside it', () => {
    const [row] = onePerName([light, dark], 'light');
    expect(row.otherDecls).toEqual([
      { selector: 'theme:dark', file: 'tokens.css', rawValue: '#000', scopeKind: 'theme', theme: 'dark' },
    ]);
  });

  it('keeps a name only another theme declares', () => {
    expect(onePerName([light, dark, darkOnly], 'light').map(t => t.name)).toEqual(['--bg', '--glow']);
  });

  it('leaves a single-theme list as it is', () => {
    expect(onePerName([lightOnly], 'light')).toEqual([lightOnly]);
  });
});

describe('withVariantRows — every variant at once', () => {
  const variants: Variant[] = [
    { id: 'theme:light', axis: 'scheme', label: 'Light', isDefault: true },
    { id: 'theme:dark',  axis: 'scheme', label: 'Dark' },
  ];

  it('gives a token a card for each of its other variants when none is picked', () => {
    const [row] = withVariantRows([surface], none, 'light');
    expect(row.variants?.map(v => [v.theme ?? 'base', v.rawValue])).toEqual([['dark', '#111'], ['base', '#eee']]);
    expect(row.rawValue).toBe('#fff');
  });

  it('leaves a token with one declaration alone', () => {
    expect(withVariantRows([lightOnly], none, 'light')[0]).toBe(lightOnly);
  });

  it('shows only the variants the selection allows', () => {
    // Dark picked: the token is projected to its dark row first, and what is left is what matches it.
    const [row] = withVariantRows(projectTokens([surface], dark, 'light'), dark, 'light');
    expect(row.theme).toBe('dark');
    expect(row.variants).toBeUndefined();
  });

  it('shows the default scheme\'s breakpoint overrides beside it when light is picked', () => {
    const [row] = withVariantRows(projectTokens([surface], light, 'light'), light, 'light');
    expect(row.variants?.map(v => v.rawValue)).toEqual(['#eee']);
  });

  it('draws a variant written twice once', () => {
    const twice = token({
      name: '--x', rawValue: '1',
      otherDecls: [
        { selector: '[data-theme="dark"]', file: 'a.css', rawValue: '2', scopeKind: 'theme', theme: 'dark' },
        { selector: '@media (prefers-color-scheme: dark) :root', file: 'b.css', rawValue: '3', scopeKind: 'theme', theme: 'dark' },
      ],
    });
    expect(withVariantRows([twice], none, 'light')[0].variants?.map(v => v.rawValue)).toEqual(['2']);
  });

  it('does not repeat the base declaration as a variant of the default theme', () => {
    const explicitLight = token({
      name: '--y', rawValue: '1',
      otherDecls: [{ selector: '[data-theme="light"]', file: 'a.css', rawValue: '1', scopeKind: 'theme', theme: 'light' }],
    });
    expect(withVariantRows([explicitLight], none, 'light')[0].variants).toBeUndefined();
  });

  it('re-reads the references of each variant\'s own value', () => {
    const aliased = token({
      name: '--bg', rawValue: 'var(--a)', refs: ['--a'],
      otherDecls: [{ selector: '[data-theme="dark"]', file: 'dark.css', rawValue: 'var(--b)', scopeKind: 'theme', theme: 'dark' }],
    });
    expect(withVariantRows([aliased], none, 'light')[0].variants?.[0].refs).toEqual(['--b']);
  });

  it('leaves a composite alone — it is drawn per parameter', () => {
    const shadow = token({
      name: '--shadow', rawValue: '0px 2px 4px 0px rgba(0, 0, 0, 0.2)', dtcgType: 'shadow',
      otherDecls: [{ selector: '[data-theme="dark"]', file: 'dark.css', rawValue: '0px 2px 4px 0px #000', scopeKind: 'theme', theme: 'dark' }],
    });
    expect(withVariantRows([shadow], none, 'light')[0].variants).toBeUndefined();
  });

  it('names a card by its token and variant', () => {
    expect(variantCardId('--surface', variantKeyOf({ theme: 'dark' }, 'light'))).toBe('--surface@dark|');
    expect(variantKeyOf({ media: ['(min-width: 768px)'] }, 'light')).toBe('light|(min-width: 768px)');
  });

  it('puts a chip on a card for its mode, and for any breakpoint', () => {
    expect(variantChipsOf({ theme: 'dark' }, variants, 'light')).toEqual(['Dark']);
    expect(variantChipsOf({}, variants, 'light')).toEqual(['Light']);
    expect(variantChipsOf({ media: ['(min-width: 768px)'] }, variants, 'light')).toEqual(['Light', '≥ 768px']);
  });

  it('calls a declaration made outside any theme "Default" when the project names no default', () => {
    expect(variantChipsOf({}, [], undefined)).toEqual(['Default']);
  });
});
