// "Remap as…": every category a token can be moved to (see lib/remap.ts).
import { describe, it, expect } from 'vitest';
import { inferDtcgType } from '../src/lib/dtcgType';
import { remapTarget, setTokenType, setTokenValue, coerceJsonValue } from '../src/lib/jsonEdit';
import {
  normaliseRemapCategory, remapDisplayType, remapJsonValue, remapSpec, REMAP_CATEGORIES, valueFitsCategory,
} from '../src/lib/remap';

describe('the categories a token can be remapped to', () => {
  it('are the sidebar\'s categories that are a type of token', () => {
    expect([...REMAP_CATEGORIES]).toEqual([
      'color', 'numerical', 'spacing', 'timing', 'font', 'string', 'composite', 'effects', 'animation', 'boolean',
    ]);
  });

  it('give every category a type and a reset value that belong together', () => {
    for (const c of REMAP_CATEGORIES) {
      const { dtcgType, reset } = remapSpec(c);
      expect(dtcgType, c).toBeTruthy();
      // The reset reads back as the category's own type in a CSS project, where the type is inferred.
      // (Booleans have no CSS form to infer from; the override carries it.)
      if (c !== 'boolean') { expect(valueFitsCategory(c, '--x', reset), c).toBe(true); }
    }
  });

  it('infers the types the categories name', () => {
    expect(inferDtcgType('--x', remapSpec('numerical').reset)).toBe('number');
    expect(inferDtcgType('--x', remapSpec('timing').reset)).toBe('duration');
    expect(inferDtcgType('--x', remapSpec('animation').reset)).toBe('cubicBezier');
    expect(inferDtcgType('--x', remapSpec('effects').reset)).toBe('shadow');
    expect(inferDtcgType('--x', remapSpec('composite').reset)).toBe('typography');
  });

  it('reads the old "text" remap as the string category', () => {
    expect(normaliseRemapCategory('text')).toBe('string');
    expect(normaliseRemapCategory('spacing')).toBe('spacing');
    expect(normaliseRemapCategory('selectors')).toBeUndefined();
    expect(normaliseRemapCategory(7)).toBeUndefined();
  });

  it('draw only colour, text and spacing differently', () => {
    expect(remapDisplayType('color')).toBe('color');
    expect(remapDisplayType('spacing')).toBe('spacing');
    expect(['font', 'string', 'composite'].map(c => remapDisplayType(c as never))).toEqual(['text', 'text', 'text']);
    expect(['numerical', 'timing', 'effects', 'animation', 'boolean'].map(c => remapDisplayType(c as never))).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

describe('a value that already fits', () => {
  it('is kept', () => {
    expect(valueFitsCategory('color', '--x', '#336699')).toBe(true);
    expect(valueFitsCategory('spacing', '--x', '8px')).toBe(true);
    expect(valueFitsCategory('numerical', '--x', '400')).toBe(true);
    expect(valueFitsCategory('timing', '--x', '200ms')).toBe(true);
    expect(valueFitsCategory('string', '--x', '"Hello"')).toBe(true);
    expect(valueFitsCategory('boolean', '--x', 'false')).toBe(true);
    expect(valueFitsCategory('font', '--x', 'Inter, sans-serif')).toBe(true);
  });

  it('is replaced when it belongs to another category, or is a reference', () => {
    expect(valueFitsCategory('color', '--x', '8px')).toBe(false);
    expect(valueFitsCategory('spacing', '--x', '#fff')).toBe(false);
    expect(valueFitsCategory('boolean', '--x', 'yes')).toBe(false);
    expect(valueFitsCategory('string', '--x', 'plain')).toBe(false);
    expect(valueFitsCategory('color', '--x', 'var(--brand)')).toBe(false);
  });
});

describe('writing a remap into a token file', () => {
  const file = JSON.stringify({ a: { b: { $type: 'color', $value: '#112233' } } }, null, 2);
  const remap = (category: Parameters<typeof remapTarget>[0]) => {
    const { dtcgType } = remapTarget(category);
    const value = remapJsonValue(normaliseRemapCategory(category)!);
    return JSON.parse(setTokenValue(setTokenType(file, ['a', 'b'], dtcgType), ['a', 'b'], value)).a.b;
  };

  it('writes a value of the right JSON shape for every category', () => {
    expect(remap('numerical')).toEqual({ $type: 'number', $value: 0 });
    expect(remap('timing')).toEqual({ $type: 'duration', $value: '0ms' });
    expect(remap('boolean')).toEqual({ $type: 'boolean', $value: true });
    expect(remap('animation')).toEqual({ $type: 'cubicBezier', $value: [0.25, 0.1, 0.25, 1] });
    expect(remap('font')).toEqual({ $type: 'fontFamily', $value: 'sans-serif' });
    expect(remap('string')).toEqual({ $type: 'string', $value: 'Text' });
  });

  it('writes composites as DTCG objects, not CSS text', () => {
    const type = remap('composite');
    expect(type.$type).toBe('typography');
    expect(type.$value).toMatchObject({ fontFamily: 'sans-serif', fontSize: '16px', lineHeight: 1.5 });
    const shadow = remap('effects');
    expect(shadow.$type).toBe('shadow');
    expect(JSON.stringify(shadow.$value)).toContain('offsetX');
  });

  it('keeps the canvas-side coercion for the scalar types in step with the written value', () => {
    expect(coerceJsonValue(remapSpec('numerical').reset, 'number')).toBe(0);
    expect(coerceJsonValue(remapSpec('boolean').reset, 'boolean')).toBe(true);
  });
});
