import { describe, it, expect } from 'vitest';
import {
  buildVariants, declInVariant, declMatches, isSchemeTheme, mediaLabel,
  nextVariantSelection, pruneSelection, type VariantDecl,
} from '../src/lib/variants';
import type { ThemeInfo } from '../src/lib/themeInference';

const info = (id: string, scheme: ThemeInfo['scheme'], isDefault = false): ThemeInfo =>
  ({ id, scheme, isDefault, confidence: 'declared', evidence: [] });

describe('buildVariants', () => {
  const themeInfo = [info('light', 'light', true), info('dark', 'dark'), info('acme', 'other')];
  const decls: VariantDecl[] = [
    { scopeKind: 'base' },
    { scopeKind: 'conditional', media: ['(min-width: 1024px)'] },
    { scopeKind: 'conditional', media: ['(min-width: 768px)'] },
    { scopeKind: 'conditional', media: ['(min-width: 768px)'] },
  ];

  it('groups schemes, then brands, then breakpoints', () => {
    const v = buildVariants({ themeInfo, defaultTheme: 'light', decls });
    expect(v.map(x => [x.axis, x.id])).toEqual([
      ['scheme', 'theme:light'], ['scheme', 'theme:dark'],
      ['brand', 'theme:acme'],
      ['media', 'media:(min-width: 768px)'], ['media', 'media:(min-width: 1024px)'],
    ]);
  });

  it('marks the default scheme and lists each breakpoint once, narrowest first', () => {
    const v = buildVariants({ themeInfo, defaultTheme: 'light', decls });
    expect(v.find(x => x.id === 'theme:light')?.isDefault).toBe(true);
    expect(v.filter(x => x.axis === 'media').map(x => x.label)).toEqual(['≥ 768px', '≥ 1024px']);
  });

  it('offers nothing for a project with no themes and no breakpoints', () => {
    expect(buildVariants({ decls: [{ scopeKind: 'base' }] })).toEqual([]);
  });

  it('reads an accessibility mode as a scheme, not a brand', () => {
    expect(isSchemeTheme({ id: 'forced-colors', scheme: 'other' })).toBe(true);
    expect(isSchemeTheme({ id: 'high-contrast', scheme: 'other' })).toBe(true);
    expect(isSchemeTheme({ id: 'acme', scheme: 'other' })).toBe(false);
  });
});

describe('mediaLabel', () => {
  it('names width breakpoints', () => {
    expect(mediaLabel('(min-width: 768px)')).toBe('≥ 768px');
    expect(mediaLabel('(max-width: 767px)')).toBe('≤ 767px');
    expect(mediaLabel('(min-width: 600px) and (max-width: 900px)')).toBe('600px–900px');
  });

  it('keeps any other query as written, minus a leading media type', () => {
    expect(mediaLabel('print')).toBe('print');
    expect(mediaLabel('screen and (orientation: landscape)')).toBe('(orientation: landscape)');
  });
});

describe('declInVariant / declMatches', () => {
  it('puts a base declaration in the default scheme, and a themed one in its own', () => {
    expect(declInVariant({ scopeKind: 'base' }, 'theme:light', 'light')).toBe(true);
    expect(declInVariant({ scopeKind: 'base' }, 'theme:dark', 'light')).toBe(false);
    expect(declInVariant({ scopeKind: 'theme', theme: 'dark' }, 'theme:dark', 'light')).toBe(true);
    expect(declInVariant({ scopeKind: 'theme', theme: 'dark' }, 'theme:light', 'light')).toBe(false);
  });

  it('puts a breakpoint override with no theme in the default scheme', () => {
    const decl: VariantDecl = { scopeKind: 'conditional', media: ['(min-width: 768px)'] };
    expect(declInVariant(decl, 'theme:light', 'light')).toBe(true);
    expect(declInVariant(decl, 'theme:dark', 'light')).toBe(false);
    expect(declInVariant({ scopeKind: 'conditional' }, 'theme:light', 'light')).toBe(false);
  });

  it('puts a declaration in each breakpoint it sits inside', () => {
    const decl: VariantDecl = { scopeKind: 'conditional', media: ['(min-width: 768px)'] };
    expect(declInVariant(decl, 'media:(min-width: 768px)')).toBe(true);
    expect(declInVariant(decl, 'media:(min-width: 1024px)')).toBe(false);
  });

  it('needs every selected variant to match', () => {
    const decl: VariantDecl = { scopeKind: 'theme', theme: 'dark', media: ['(min-width: 768px)'] };
    expect(declMatches(decl, new Set(['theme:dark', 'media:(min-width: 768px)']), 'light')).toBe(true);
    expect(declMatches(decl, new Set(['theme:light', 'media:(min-width: 768px)']), 'light')).toBe(false);
  });
});

describe('selection', () => {
  const v = buildVariants({
    themeInfo: [info('light', 'light', true), info('dark', 'dark'), info('acme', 'other')],
    defaultTheme: 'light',
    decls: [{ media: ['(min-width: 768px)'] }],
  });

  it('keeps one variant per axis: a second scheme replaces the first', () => {
    const one = nextVariantSelection(new Set(), 'theme:dark', v);
    expect([...nextVariantSelection(one, 'theme:light', v)]).toEqual(['theme:light']);
  });

  it('combines variants from different axes', () => {
    const sel = nextVariantSelection(nextVariantSelection(new Set(), 'theme:dark', v), 'media:(min-width: 768px)', v);
    expect([...sel].sort()).toEqual(['media:(min-width: 768px)', 'theme:dark']);
  });

  it('clears an axis when its selected variant is clicked again', () => {
    const one = nextVariantSelection(new Set(), 'theme:dark', v);
    expect(nextVariantSelection(one, 'theme:dark', v).size).toBe(0);
  });

  it('drops a saved choice the project no longer offers', () => {
    expect([...pruneSelection(new Set(['theme:dark', 'theme:gone']), v)]).toEqual(['theme:dark']);
  });
});
