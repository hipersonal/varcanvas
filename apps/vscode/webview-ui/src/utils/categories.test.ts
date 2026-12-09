import { describe, it, expect } from 'vitest';
import type { CategoryId } from './categories';
import {
  CATEGORIES, categoryCounts, categoryOfSet, categoryOfToken, categoryTree, toggleCategory, categoryOfType, inAnyCategory, inCategory, nextCategorySelection, parentOf,
} from './categories';

describe('categoryOfType', () => {
  it('reads the category from the DTCG type, not the name', () => {
    expect(categoryOfType('color')).toBe('color');
    expect(categoryOfType('dimension')).toBe('spacing');
    expect(categoryOfType('number')).toBe('numerical');
    expect(categoryOfType('duration')).toBe('timing');
    expect(categoryOfType('fontFamily')).toBe('font');
    expect(categoryOfType('fontWeight')).toBe('font');
    expect(categoryOfType('typography')).toBe('composite');
    expect(categoryOfType('string')).toBe('string');
    expect(categoryOfType('shadow')).toBe('effects');
  });

  it('leaves a type with no home, or none at all, uncategorised', () => {
    expect(categoryOfType('border')).toBeUndefined();
    expect(categoryOfType(undefined)).toBeUndefined();
    expect(categoryOfToken({})).toBeUndefined();
  });
});

describe('categoryOfSet', () => {
  it('makes a colour set a child of Color, so it shows under Color and under sets', () => {
    expect(categoryOfSet({ tokens: [{ dtcgType: 'color' }] })).toBe('color-sets');
  });

  it('gives any other set its members\' category', () => {
    expect(categoryOfSet({ tokens: [{ dtcgType: 'dimension' }] })).toBe('spacing');
    expect(categoryOfSet({ tokens: [{ dtcgType: 'number' }] })).toBe('numerical');
  });
});

describe('inCategory', () => {
  it('matches a category by itself', () => {
    expect(inCategory('spacing', 'spacing')).toBe(true);
    expect(inCategory('number' as never, 'spacing')).toBe(false);
  });

  it('lets a parent match everything beneath it', () => {
    expect(inCategory('spacing', 'numerical')).toBe(true);
    expect(inCategory('timing', 'numerical')).toBe(true);
    expect(inCategory('numerical', 'numerical')).toBe(true);
    expect(inCategory('color-sets', 'color')).toBe(true);
    expect(inCategory('composite', 'font')).toBe(true);
  });

  it('does not let a child match its parent or its siblings', () => {
    expect(inCategory('numerical', 'spacing')).toBe(false);
    expect(inCategory('timing', 'spacing')).toBe(false);
    expect(inCategory('color', 'color-sets')).toBe(false);
  });

  it('never matches an uncategorised token', () => {
    expect(inCategory(undefined, 'color')).toBe(false);
  });
});

describe('the category tree', () => {
  it('lists every child after its parent, with no orphans', () => {
    const ids = CATEGORIES.map(c => c.id);
    for (const c of CATEGORIES) {
      if (c.parent) { expect(ids.indexOf(c.parent)).toBeGreaterThanOrEqual(0); expect(ids.indexOf(c.parent)).toBeLessThan(ids.indexOf(c.id)); }
    }
    expect(parentOf('spacing')).toBe('numerical');
    expect(parentOf('color')).toBeUndefined();
  });

  it('disables only what no token can reach, remapping included', () => {
    expect(CATEGORIES.filter(c => !c.supported).map(c => c.id)).toEqual(['selectors']);
  });
});

describe('inAnyCategory', () => {
  it('matches what is in any one of the selected categories', () => {
    const active = new Set<CategoryId>(['numerical', 'font']);
    expect(inAnyCategory('spacing', active)).toBe(true);
    expect(inAnyCategory('composite', active)).toBe(true);
    expect(inAnyCategory('color', active)).toBe(false);
    expect(inAnyCategory(undefined, active)).toBe(false);
  });
});

describe('nextCategorySelection', () => {
  it('a plain click filters on that category alone, taking the others out', () => {
    const both = new Set<CategoryId>(['numerical', 'font']);
    expect([...nextCategorySelection(new Set(), 'numerical')]).toEqual(['numerical']);
    expect([...nextCategorySelection(both, 'composite')]).toEqual(['composite']);
    expect([...nextCategorySelection(both, 'numerical')]).toEqual(['numerical']);
  });

  it('a plain click on the only category selected clears the filter', () => {
    expect(nextCategorySelection(new Set(['font']), 'font').size).toBe(0);
  });

  it('Cmd/Ctrl-click adds a category to the filter, so several can be combined', () => {
    const one  = nextCategorySelection(new Set(), 'numerical', true);
    const both = nextCategorySelection(one, 'composite', true);
    expect([...both].sort()).toEqual(['composite', 'numerical']);
  });

  it('Cmd/Ctrl-click on a selected category takes it out, down to no filter', () => {
    const both = new Set<CategoryId>(['numerical', 'font']);
    expect([...nextCategorySelection(both, 'numerical', true)]).toEqual(['font']);
    expect(nextCategorySelection(new Set(['font']), 'font', true).size).toBe(0);
  });

  it('does not change the selection it was given', () => {
    const prev = new Set<CategoryId>(['font']);
    nextCategorySelection(prev, 'numerical');
    nextCategorySelection(prev, 'numerical', true);
    expect([...prev]).toEqual(['font']);
  });
});

describe('categoryTree', () => {
  // A tree of the plugin's shape: Timing and Easing are types of their own, not children of Number.
  const tree = categoryTree<string>([
    { id: 'color' }, { id: 'color-sets', parent: 'color' }, { id: 'numerical' }, { id: 'timing' }, { id: 'string' },
  ]);

  it('shows a category and everything beneath it', () => {
    expect(tree.inCategory('color-sets', 'color')).toBe(true);
    expect(tree.inCategory('color', 'color')).toBe(true);
    expect(tree.inCategory('color', 'color-sets')).toBe(false);
  });

  it('does not take a sibling for a child: Number does not show Timing here', () => {
    expect(tree.inCategory('timing', 'numerical')).toBe(false);
    expect(tree.inCategory('timing', 'timing')).toBe(true);
  });

  it('shows nothing of an uncategorised thing, and everything for no filter', () => {
    expect(tree.inCategory(undefined, 'color')).toBe(false);
    expect(tree.inAnyCategory('color', new Set(['numerical', 'color']))).toBe(true);
    expect(tree.inAnyCategory('string', new Set(['numerical', 'color']))).toBe(false);
  });

  it('is the same rules the shared tree uses, with its own parents', () => {
    expect(inCategory('timing', 'numerical')).toBe(true);   // shared tree: Timing is under Numerical
    expect(toggleCategory(new Set(['a']), 'b')).toEqual(new Set(['a', 'b']));
    expect(toggleCategory(new Set(['a', 'b']), 'a')).toEqual(new Set(['b']));
  });
});

describe('categoryCounts', () => {
  const tok = (name: string, dtcgType: string) => ({ name, dtcgType });

  it('counts a parent with what is under it, as selecting it shows them', () => {
    const counts = categoryCounts({
      tokens: [tok('--a', 'color'), tok('--gap', 'dimension'), tok('--fast', 'duration'), tok('--n', 'number')],
      collections: [],
    });
    expect(counts.get('color')).toBe(1);
    expect(counts.get('spacing')).toBe(1);
    expect(counts.get('timing')).toBe(1);
    expect(counts.get('numerical')).toBe(3);
    expect(counts.get('boolean')).toBeUndefined();
  });

  it('counts a token once, however many themes declare it', () => {
    const counts = categoryCounts({ tokens: [tok('--a', 'color'), tok('--a', 'color')], collections: [] });
    expect(counts.get('color')).toBe(1);
  });

  it('counts the colour sets, and the tokens inside them as colours', () => {
    const counts = categoryCounts({
      tokens: [],
      collections: [{ id: '--blue', tokens: [tok('--blue-100', 'color'), tok('--blue-900', 'color')] }, { id: '--gaps', tokens: [tok('--gap-1', 'dimension')] }],
    });
    expect(counts.get('color-sets')).toBe(1);
    expect(counts.get('color')).toBe(2);
    expect(counts.get('spacing')).toBe(1);
  });
});
