// The category filter, in Figma's variable model (VAR-130's tree, as the plugin has it).
//
// A Figma variable has one of a handful of types, and the variables panel filters
// on them: Color, Number, String, Boolean, and the newer Timing and Easing. Those
// are the categories here, each a type of its own. (The VS Code app's tree is CSS's:
// Timing under Numerical, String under Font, and Composite, Effects and Selectors,
// none of which a variable can be.) The rules are the shared ones, `categoryTree`;
// only who is whose parent differs.

import { categoryTree, selectCategory, type CategoryId } from '@varcanvas/ui/utils/categories';
import type { RemapType } from '../shared/protocol';

export interface FigmaCategory {
  /** Reuses the shared ids, so the sidebar's icons and the shared rules apply unchanged. */
  id: CategoryId;
  label: string;
  parent?: CategoryId;
}

/** In the order the sidebar lists them. */
export const FIGMA_CATEGORIES: readonly FigmaCategory[] = [
  { id: 'color',      label: 'Color' },
  // A generated ramp is its own thing under Color, as in the VS Code app.
  { id: 'color-sets', label: 'Sets', parent: 'color' },
  { id: 'numerical',  label: 'Number' },
  { id: 'string',     label: 'String' },
  { id: 'boolean',    label: 'Boolean' },
  { id: 'timing',     label: 'Timing' },
  { id: 'animation',  label: 'Easing' },
];

/**
 * "Remap as…": the categories a variable can be made, and the Figma type each is. The ones a card can edit: the
 * rest (Boolean, Timing, Easing) can be read but not written here yet, so nothing is remapped into them.
 */
export const REMAP_TARGETS: ReadonlyArray<{ id: CategoryId; label: string; type: RemapType }> = [
  { id: 'color',     label: 'Color',  type: 'COLOR' },
  { id: 'numerical', label: 'Number', type: 'FLOAT' },
  { id: 'string',    label: 'String', type: 'STRING' },
];

export const figmaTree = categoryTree(FIGMA_CATEGORIES);
export const selectFigmaCategory = (prev: ReadonlySet<CategoryId>, id: CategoryId, additive: boolean) => selectCategory(prev, id, additive);

/**
 * The Figma type a token is, read from the `$type` the adapter gave it (resolved through its
 * links, so a variable that aliases a colour is a colour). A font weight is a Number and a font
 * family a String, as in Figma. Undefined when there is no type to read.
 */
export function figmaCategoryOfType(dtcgType: string | undefined): CategoryId | undefined {
  switch (dtcgType) {
    case 'color':
    case 'gradient':     return 'color';
    case 'dimension':
    case 'number':
    case 'fontWeight':   return 'numerical';
    case 'string':
    case 'fontFamily':   return 'string';
    case 'boolean':      return 'boolean';
    case 'duration':     return 'timing';
    case 'cubicBezier':  return 'animation';
    default:             return undefined;
  }
}

export const figmaCategoryOfToken = (token: { dtcgType?: string }): CategoryId | undefined => figmaCategoryOfType(token.dtcgType);

/** A set of colours is `Sets`; any other set is the type of its members. */
export function figmaCategoryOfSet(set: { tokens: ReadonlyArray<{ dtcgType?: string }> }): CategoryId | undefined {
  const member = figmaCategoryOfType(set.tokens[0]?.dtcgType);
  return member === 'color' ? 'color-sets' : member;
}

/** Whether a token shows under the categories picked; with none picked everything shows. */
export function tokenInCategories(token: { dtcgType?: string }, active: ReadonlySet<CategoryId>): boolean {
  return active.size === 0 || figmaTree.inAnyCategory(figmaCategoryOfToken(token), active);
}

export function setInCategories(set: { tokens: ReadonlyArray<{ dtcgType?: string }> }, active: ReadonlySet<CategoryId>): boolean {
  return active.size === 0 || figmaTree.inAnyCategory(figmaCategoryOfSet(set), active);
}

/**
 * How many each category holds in the whole file, for the sidebar's badges: the variables
 * of each type (a name once, however many modes it has), and for Sets the colour sets.
 */
export function categoryCounts(graph: {
  tokens: ReadonlyArray<{ name: string; dtcgType?: string }>;
  collections: ReadonlyArray<{ prefix: string; tokens: ReadonlyArray<{ dtcgType?: string }> }>;
}): Map<CategoryId, number> {
  const names = new Map<CategoryId, Set<string>>();
  for (const t of graph.tokens) {
    const id = figmaCategoryOfToken(t);
    if (id) { (names.get(id) ?? names.set(id, new Set()).get(id)!).add(t.name); }
  }
  const counts = new Map<CategoryId, number>([...names].map(([id, set]) => [id, set.size]));
  // A set has a card per mode; it is one set.
  const sets = new Set(graph.collections.filter(c => figmaCategoryOfSet(c) === 'color-sets').map(c => c.prefix));
  if (sets.size > 0) { counts.set('color-sets', sets.size); }
  return counts;
}
