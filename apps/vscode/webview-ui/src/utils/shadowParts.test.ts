import { describe, it, expect } from 'vitest';
import { shadowLayersOf, shadowPartCategory, shadowParts, shadowRefEdges, withShadowPart } from './shadowParts';

const card2 = { rawValue: '0px 10px 15px -3px var(--shadow-color)', dtcgType: 'shadow' };

describe('shadowLayersOf', () => {
  it('reads a shadow token', () => {
    expect(shadowLayersOf(card2)).toHaveLength(1);
  });

  it('leaves aliases and non-shadows as ordinary cards', () => {
    expect(shadowLayersOf({ rawValue: 'var(--shadow-md)', dtcgType: 'shadow' })).toBeNull();
    expect(shadowLayersOf({ rawValue: '0 2px 4px red', dtcgType: 'string' })).toBeNull();
  });
});

describe('shadowParts', () => {
  it('gives one row per parameter, the reference as a ref', () => {
    expect(shadowParts(shadowLayersOf(card2)!)).toEqual([
      { role: 'offsetX', label: 'x-offset',      value: '0px' },
      { role: 'offsetY', label: 'y-offset',      value: '10px' },
      { role: 'blur',    label: 'blur-radius',   value: '15px' },
      { role: 'spread',  label: 'spread-radius', value: '-3px' },
      { role: 'color',   label: 'shadow-color',  ref: '--shadow-color' },
    ]);
  });

  it('shows what CSS assumes for omitted parameters', () => {
    const parts = shadowParts(shadowLayersOf({ rawValue: '2px 4px red', dtcgType: 'shadow' })!);
    expect(parts.find(p => p.role === 'spread')?.value).toBe('0');
  });

  it('prefixes rows by layer and adds an inset row when set', () => {
    const parts = shadowParts(shadowLayersOf({ rawValue: 'inset 0 1px red, 0 2px blue', dtcgType: 'shadow' })!);
    expect(parts.map(p => p.label)).toContain('layer 1 · inset');
    expect(parts.find(p => p.role === '1.color')).toMatchObject({ label: 'layer 2 · shadow-color', value: 'blue' });
  });
});

describe('shadowRefEdges', () => {
  it('pairs each reference with the parameter it feeds', () => {
    expect(shadowRefEdges(shadowLayersOf({ rawValue: '0 var(--y) 4px var(--ink)', dtcgType: 'shadow' })!))
      .toEqual([{ ref: '--y', role: 'offsetY' }, { ref: '--ink', role: 'color' }]);
  });
});

describe('withShadowPart', () => {
  it('rewrites one parameter and keeps the rest as written', () => {
    expect(withShadowPart(card2.rawValue, 'blur', '20px')).toBe('0px 10px 20px -3px var(--shadow-color)');
    expect(withShadowPart(card2.rawValue, 'color', 'rgba(0, 0, 0, 0.1)')).toBe('0px 10px 15px -3px rgba(0, 0, 0, 0.1)');
  });

  it('is null for a role the value has no room for', () => {
    expect(withShadowPart(card2.rawValue, '3.color', 'red')).toBeNull();
  });
});

describe('shadowPartCategory', () => {
  it('asks colours for the colour row and sizes for the rest', () => {
    expect(shadowPartCategory('color')).toBe('color');
    expect(shadowPartCategory('1.blur')).toBe('spacing');
    expect(shadowPartCategory('inset')).toBeNull();
  });
});
