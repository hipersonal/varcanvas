// Turning tokens declared once per theme into the rows and set cards the canvas draws.
//
// Shared by every source that knows its themes up front: the Style Dictionary
// reader (one build per theme) and the Figma plugin (one mode per theme). Pure.

import {
  computeLevels, computeTypes, detectCollections, tagThemeCollections,
  type CollectionEntry, type TokenEntry,
} from '../tokenParser';

/**
 * Levels and types are resolved per theme. A themed source overrides a handful
 * of tokens and inherits the rest, so each theme resolves against the base
 * theme's tokens with its own declarations layered on top. Without that, every
 * dark token would look like a primitive, its reference target being absent
 * from its own theme.
 *
 * Only a theme's own declarations become rows; the inherited ones were
 * scaffolding for reference resolution. One card per (set, theme), so a dark
 * ramp can be seen beside its light twin (VAR-168).
 *
 * Mutates the entries it is given (level, type), as `computeLevels` does.
 */
export function resolveThemedTokens(
  byTheme: ReadonlyMap<string, TokenEntry[]>,
  baseTheme: string,
): { tokens: TokenEntry[]; collections: CollectionEntry[] } {
  const baseTokens = byTheme.get(baseTheme) ?? [];
  const tokens: TokenEntry[] = [];
  const collections: CollectionEntry[] = [];

  for (const [theme, themeTokens] of byTheme) {
    const resolveMap = new Map<string, TokenEntry>();
    if (theme !== baseTheme) {
      for (const t of baseTokens) { resolveMap.set(t.name, t); }
    }
    for (const t of themeTokens) { resolveMap.set(t.name, t); }

    computeLevels(resolveMap);
    computeTypes(resolveMap);

    const own = new Set(themeTokens.map(t => t.name));
    const ownEntries = [...resolveMap.values()].filter(t => own.has(t.name));
    tokens.push(...ownEntries);

    const themeMap = new Map(ownEntries.map(t => [t.name, t]));
    collections.push(...tagThemeCollections(detectCollections(themeMap), theme, {
      isBase:     theme === baseTheme,
      multiTheme: byTheme.size > 1,
    }));
  }
  return { tokens, collections };
}
