import { describe, expect, it } from 'vitest';
import type { CategoryId } from '@varcanvas/ui/utils/categories';
import {
  categoryCounts, FIGMA_CATEGORIES, figmaCategoryOfSet, figmaCategoryOfType, figmaTree, setInCategories, tokenInCategories,
} from '../src/ui/figmaCategories';

const pick = (...ids: CategoryId[]) => new Set<CategoryId>(ids);

describe('the categories are Figma\'s variable types', () => {
  it('lists Color, Number, String, Boolean, Timing and Easing, with Sets under Color', () => {
    expect(FIGMA_CATEGORIES.map(c => c.label)).toEqual(['Color', 'Sets', 'Number', 'String', 'Boolean', 'Timing', 'Easing']);
    expect(FIGMA_CATEGORIES.filter(c => c.parent).map(c => [c.label, c.parent])).toEqual([['Sets', 'color']]);
  });

  it('has none of the CSS-only ones', () => {
    const ids = FIGMA_CATEGORIES.map(c => c.id);
    for (const css of ['composite', 'effects', 'selectors', 'font', 'spacing'] as const) { expect(ids).not.toContain(css); }
  });
});

describe('figmaCategoryOfType', () => {
  it('maps what the adapter produces to the Figma type it came from', () => {
    expect(figmaCategoryOfType('color')).toBe('color');
    for (const t of ['dimension', 'number', 'fontWeight']) { expect(figmaCategoryOfType(t)).toBe('numerical'); }
    for (const t of ['string', 'fontFamily']) { expect(figmaCategoryOfType(t)).toBe('string'); }
    expect(figmaCategoryOfType('boolean')).toBe('boolean');
    expect(figmaCategoryOfType('duration')).toBe('timing');
    expect(figmaCategoryOfType('cubicBezier')).toBe('animation');
  });

  it('gives a type with no home no category', () => {
    expect(figmaCategoryOfType(undefined)).toBeUndefined();
    expect(figmaCategoryOfType('shadow')).toBeUndefined();
  });
});

describe('sets', () => {
  it('a set of colours is Sets, and any other set is its members\' type', () => {
    expect(figmaCategoryOfSet({ tokens: [{ dtcgType: 'color' }] })).toBe('color-sets');
    expect(figmaCategoryOfSet({ tokens: [{ dtcgType: 'dimension' }] })).toBe('numerical');
    expect(figmaCategoryOfSet({ tokens: [] })).toBeUndefined();
  });
});

describe('filtering', () => {
  it('filters nothing when nothing is picked', () => {
    expect(tokenInCategories({ dtcgType: 'boolean' }, pick())).toBe(true);
    expect(tokenInCategories({}, pick())).toBe(true);
    expect(setInCategories({ tokens: [] }, pick())).toBe(true);
  });

  it('keeps what is in a picked category and drops the rest, an untyped token included', () => {
    expect(tokenInCategories({ dtcgType: 'color' }, pick('color'))).toBe(true);
    expect(tokenInCategories({ dtcgType: 'dimension' }, pick('color'))).toBe(false);
    expect(tokenInCategories({}, pick('color'))).toBe(false);
  });

  it('Color takes in Sets, Sets takes only sets, and Number does not take Timing', () => {
    const colours = { tokens: [{ dtcgType: 'color' }] };
    expect(setInCategories(colours, pick('color'))).toBe(true);
    expect(setInCategories(colours, pick('color-sets'))).toBe(true);
    expect(tokenInCategories({ dtcgType: 'color' }, pick('color-sets'))).toBe(false);
    expect(tokenInCategories({ dtcgType: 'duration' }, pick('numerical'))).toBe(false);
    expect(figmaTree.inCategory('timing', 'numerical')).toBe(false);
  });

  it('combines categories with OR', () => {
    expect(tokenInCategories({ dtcgType: 'boolean' }, pick('color', 'boolean'))).toBe(true);
    expect(tokenInCategories({ dtcgType: 'string' }, pick('color', 'boolean'))).toBe(false);
  });
});

describe('categoryCounts', () => {
  const t = (name: string, dtcgType: string) => ({ name, dtcgType });
  it('counts each type\'s variables once, whatever their modes, and Sets as sets', () => {
    const counts = categoryCounts({
      tokens: [t('--a', 'color'), t('--a', 'color'), t('--b', 'color'), t('--gap', 'dimension'), t('--on', 'boolean')],
      collections: [
        { prefix: '--blue', tokens: [{ dtcgType: 'color' }] },
        { prefix: '--blue', tokens: [{ dtcgType: 'color' }] },   // its dark card
        { prefix: '--space', tokens: [{ dtcgType: 'dimension' }] },
      ],
    });
    expect(Object.fromEntries(counts)).toEqual({ color: 2, numerical: 1, boolean: 1, 'color-sets': 1 });
  });
});
