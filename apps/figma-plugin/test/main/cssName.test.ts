import { describe, expect, it } from 'vitest';
import { assignCssNames, leafOf, slugName, slugSegment } from '../../src/shared/cssName';

const input = (id: string, name: string, collectionName = 'C', codeSyntax: Record<string, string> = {}) =>
  ({ id, name, collectionId: 'c', collectionName, codeSyntax });

describe('slugName', () => {
  it('turns a path into a custom property, keeping case', () => {
    expect(slugName('tokenator/primitive/brand-500')).toBe('--tokenator-primitive-brand-500');
    expect(slugName('Menu/Core/filters-cat-color')).toBe('--Menu-Core-filters-cat-color');
    expect(slugName('ProductName')).toBe('--ProductName');
  });

  it('turns spaces into dashes and drops what a name cannot hold', () => {
    expect(slugName('semantic/text-medium 2')).toBe('--semantic-text-medium-2');
    expect(slugName('a  b/c.d/e (f)')).toBe('--a-b-cd-e-f');
  });

  it('is empty when nothing is left', () => {
    expect(slugName('')).toBe('');
    expect(slugName('///')).toBe('');
    expect(slugName('日本語')).toBe('');
  });

  it('slugs one segment', () => { expect(slugSegment('  a b  ')).toBe('a-b'); });
  it('finds the leaf a rename may change', () => {
    expect(leafOf('a/b/c')).toBe('c');
    expect(leafOf('solo')).toBe('solo');
  });
});

describe('assignCssNames', () => {
  it('names every variable and keeps the first of a collision unchanged', () => {
    const { names, adjusted } = assignCssNames([
      input('1', 'Timing', 'Tiers'), input('2', 'Timing', 'Microcopies'), input('3', 'Timing', 'Microcopies'),
    ]);
    expect(names.get('1')).toBe('--Timing');
    expect(names.get('2')).toBe('--Timing--microcopies');
    expect(names.get('3')).toBe('--Timing--microcopies-2');
    expect(adjusted.map(a => a.reason)).toEqual(['collision', 'collision']);
  });

  it('never gives two variables one name', () => {
    const { names } = assignCssNames(['a b', 'a-b', 'a/b', 'A/b'].map((n, i) => input(String(i), n)));
    expect(new Set(names.values()).size).toBe(4);
  });

  it('uses codeSyntax.WEB when a designer set one, as var(--x) or --x', () => {
    const { names } = assignCssNames([
      input('1', 'brand/500', 'C', { WEB: 'var(--color-brand)' }),
      input('2', 'brand/600', 'C', { WEB: '--color-brand-dark' }),
      input('3', 'brand/700', 'C', { WEB: 'not a custom property' }),
    ]);
    expect(names.get('1')).toBe('--color-brand');
    expect(names.get('2')).toBe('--color-brand-dark');
    expect(names.get('3')).toBe('--brand-700');
  });

  it('names a variable whose name has nothing usable, and says so', () => {
    const { names, adjusted } = assignCssNames([input('VariableID:12:34', '日本語')]);
    expect(names.get('VariableID:12:34')).toBe('--variable-12-34');
    expect(adjusted).toEqual([{ id: 'VariableID:12:34', wanted: '日本語', got: '--variable-12-34', reason: 'unusable' }]);
  });

  it('is deterministic', () => {
    const list = ['a', 'a', 'b'].map((n, i) => input(String(i), n));
    expect([...assignCssNames(list).names]).toEqual([...assignCssNames(list).names]);
  });
});
