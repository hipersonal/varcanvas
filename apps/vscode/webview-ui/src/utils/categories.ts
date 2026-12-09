// Token categories for the sidebar filter (VAR-130) — Figma "nav-filters".
//
// A category is what a token IS, read from its DTCG `$type`, not what it looks
// like or what its name suggests. That is the point of the rewrite: the old
// filter matched the card's display category (colour / text / spacing), which is
// guessed from the name for anything the value does not settle — so a bare
// number, a duration, a shadow and a string all fell through or landed in the
// wrong bucket.
//
// The categories form a tree. Selecting a parent matches everything beneath it;
// selecting a child matches only that child. A category the app cannot produce
// yet is listed but disabled, as in the design.

export type CategoryId =
  | 'color' | 'color-sets'
  | 'numerical' | 'spacing' | 'timing'
  | 'font' | 'string' | 'composite'
  | 'effects' | 'selectors' | 'animation' | 'boolean';

export interface CategoryDef {
  id:         CategoryId;
  label:      string;
  /** Present on a child; the row draws an elbow and indents. */
  parent?:    CategoryId;
  /** False when no token can land here yet. The row is shown, disabled. Any token can be remapped to the rest. */
  supported:  boolean;
}

/** In the order the sidebar lists them. */
export const CATEGORIES: readonly CategoryDef[] = [
  { id: 'color',      label: 'Color',            supported: true  },
  { id: 'color-sets', label: 'sets',             supported: true,  parent: 'color' },
  { id: 'numerical',  label: 'Numerical',        supported: true  },
  { id: 'spacing',    label: 'Spacing (px/pts)', supported: true,  parent: 'numerical' },
  { id: 'timing',     label: 'Timing (ms)',      supported: true,  parent: 'numerical' },
  { id: 'font',       label: 'Font',             supported: true  },
  { id: 'string',     label: 'String',           supported: true,  parent: 'font' },
  { id: 'composite',  label: 'Composite',        supported: true,  parent: 'font' },
  // Not in the Figma component, which has no home for shadows — see VAR-130.
  { id: 'effects',    label: 'Effects',          supported: true  },
  // Class rules as component composites (VAR-173) are not parsed yet.
  { id: 'selectors',  label: 'Selectors',        supported: false },
  { id: 'animation',  label: 'Animation',        supported: true  },
  { id: 'boolean',    label: 'Boolean',          supported: true  },
];

// ── The tree, for any set of categories ──────────────────────────────────────
//
// The rules below do not depend on which categories there are, only on who is
// whose parent. The Figma plugin has its own tree (Figma's variable types:
// Timing and Easing are types of their own there, not children of anything),
// and uses the same rules through `categoryTree`.

export interface CategoryTree<Id extends string> {
  parentOf(id: Id): Id | undefined;
  /** Whether something in `category` shows while `active` is selected: the category itself, or any descendant. */
  inCategory(category: Id | undefined, active: Id): boolean;
  /** Whether something in `category` shows while any of the `active` categories is selected. An empty selection filters nothing. */
  inAnyCategory(category: Id | undefined, active: ReadonlySet<Id>): boolean;
}

export function categoryTree<Id extends string>(defs: ReadonlyArray<{ id: Id; parent?: Id }>): CategoryTree<Id> {
  const parents = new Map(defs.map(d => [d.id, d.parent]));
  const parentOf = (id: Id) => parents.get(id);
  const inCategory = (category: Id | undefined, active: Id): boolean => {
    for (let c = category; c !== undefined; c = parentOf(c)) { if (c === active) { return true; } }
    return false;
  };
  const inAnyCategory = (category: Id | undefined, active: ReadonlySet<Id>): boolean => {
    for (const a of active) { if (inCategory(category, a)) { return true; } }
    return false;
  };
  return { parentOf, inCategory, inAnyCategory };
}

const TREE = categoryTree(CATEGORIES);

export function parentOf(id: CategoryId): CategoryId | undefined {
  return TREE.parentOf(id);
}

/**
 * The most specific category a DTCG `$type` belongs to, or undefined when it
 * has none — a border, or a value the parser could not type. An untyped token
 * is still drawn; it just belongs to no filter.
 */
export function categoryOfType(dtcgType: string | undefined): CategoryId | undefined {
  switch (dtcgType) {
    case 'color':
    case 'gradient':      return 'color';
    case 'dimension':     return 'spacing';
    case 'number':        return 'numerical';
    case 'duration':      return 'timing';
    case 'fontFamily':
    case 'fontWeight':    return 'font';
    case 'typography':    return 'composite';
    case 'string':        return 'string';
    case 'shadow':        return 'effects';
    case 'cubicBezier':
    case 'transition':    return 'animation';
    case 'boolean':       return 'boolean';
    default:              return undefined;
  }
}

/** A token's category: its own `$type`, resolved through its references by the parser. */
export function categoryOfToken(token: { dtcgType?: string }): CategoryId | undefined {
  return categoryOfType(token.dtcgType);
}

/**
 * A set (collection) is its own thing under Color: a generated shade ramp is
 * not a single colour. Any other set takes the category of its members.
 */
export function categoryOfSet(set: { tokens: ReadonlyArray<{ dtcgType?: string }> }): CategoryId | undefined {
  const member = categoryOfType(set.tokens[0]?.dtcgType);
  return member === 'color' ? 'color-sets' : member;
}

/** Whether something in `category` shows while `active` is selected: the category itself, or any descendant. */
export function inCategory(category: CategoryId | undefined, active: CategoryId): boolean {
  return TREE.inCategory(category, active);
}

/** Whether something in `category` shows while any of the `active` categories is selected. An empty selection filters nothing. */
export function inAnyCategory(category: CategoryId | undefined, active: ReadonlySet<CategoryId>): boolean {
  return TREE.inAnyCategory(category, active);
}

/**
 * The selection after clicking `id` in the category tree. A plain click filters on
 * that category alone, taking any other out, and clicking the only one selected
 * clears the filter. With Cmd/Ctrl held (`additive`) the category joins the filter
 * or leaves it, so several can be filtered together (Numerical and Font, say).
 */
export function nextCategorySelection(prev: ReadonlySet<CategoryId>, id: CategoryId, additive = false): Set<CategoryId> {
  return selectCategory(prev, id, additive);
}

/** The same click for any tree. */
export function selectCategory<Id extends string>(prev: ReadonlySet<Id>, id: Id, additive: boolean): Set<Id> {
  if (additive) { return toggleCategory(prev, id); }
  return prev.size === 1 && prev.has(id) ? new Set() : new Set([id]);
}

/** The same click for any tree: the category joins the selection, or leaves it when it was in. */
export function toggleCategory<Id extends string>(prev: ReadonlySet<Id>, id: Id): Set<Id> {
  const next = new Set(prev);
  if (next.has(id)) { next.delete(id); } else { next.add(id); }
  return next;
}

/**
 * How many each category holds, for the sidebar's badges. A parent counts what is under it,
 * as selecting it shows them (Numerical includes Spacing and Timing); a token counts once,
 * however many themes declare it; Sets counts the colour sets, which are not tokens of their own.
 */
export function categoryCounts(graph: {
  tokens: ReadonlyArray<{ name: string; dtcgType?: string }>;
  collections: ReadonlyArray<{ id: string; tokens: ReadonlyArray<{ name: string; dtcgType?: string }> }>;
}): Map<CategoryId, number> {
  const names = new Map<CategoryId, Set<string>>();
  const add = (t: { name: string; dtcgType?: string }) => {
    for (let c = categoryOfToken(t); c !== undefined; c = parentOf(c)) {
      (names.get(c) ?? names.set(c, new Set()).get(c)!).add(t.name);
    }
  };
  graph.tokens.forEach(add);
  graph.collections.forEach(c => c.tokens.forEach(add));
  const counts = new Map<CategoryId, number>([...names].map(([id, set]) => [id, set.size]));
  const sets = new Set(graph.collections.filter(c => categoryOfSet(c) === 'color-sets').map(c => c.id));
  if (sets.size > 0) { counts.set('color-sets', sets.size); }
  return counts;
}
