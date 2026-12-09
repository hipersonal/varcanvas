// CSS custom-property names for Figma variables.
//
// Figma names are free text with slashes for groups (`Menu/Core/filters-cat`,
// `text-medium 2`, `ProductName`); the canvas works in CSS names. The mapping is
// ONE WAY: the variable id is the identity, and the name is derived each time.
// Nothing here parses a CSS name back into a Figma path.

const WEB_SYNTAX = /^(?:var\(\s*)?(--[A-Za-z0-9_-]+)\s*\)?$/;

/** One path segment: whitespace becomes a dash, anything else a custom property cannot hold is dropped. Case is kept. */
export function slugSegment(segment: string): string {
  return segment.trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9_-]/g, '').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
}

/** `a/b c/D` becomes `--a-b-c-D`; empty when nothing usable is left. */
export function slugName(name: string): string {
  const parts = name.split('/').map(slugSegment).filter(Boolean);
  return parts.length > 0 ? `--${parts.join('-')}` : '';
}

/**
 * What a person calls a variable wherever the plugin names one: its collection, its groups, then the variable,
 * as Figma lays them out (`Primitives/colors/blue-500`). The CSS name is only how the canvas tells variables apart.
 */
export const variablePath = (collectionName: string, variableName: string): string => `${collectionName}/${variableName}`;

/** The leaf of a Figma path: the part a rename on the canvas is allowed to change. */
export function leafOf(name: string): string { return name.split('/').pop() ?? name; }

export interface NameInput {
  id: string;
  name: string;
  collectionId: string;
  collectionName: string;
  codeSyntax: Record<string, string>;
}

export interface NameResult {
  /** Variable id to CSS name. */
  names: Map<string, string>;
  /** Variables that did not get the name their own text asked for, and why. */
  adjusted: Array<{ id: string; wanted: string; got: string; reason: 'collision' | 'unusable' }>;
}

/**
 * A name for every variable, unique across the file.
 *
 * `codeSyntax.WEB` wins when a designer has set one (`var(--x)` or `--x`).
 * Otherwise the slugged path. When two variables want the same name the first
 * in file order keeps it and each later one gets its collection's name as a
 * suffix (`--timing--microcopies`), then a number if that still clashes: a
 * variable is never dropped and never takes another's name.
 */
export function assignCssNames(inputs: readonly NameInput[]): NameResult {
  const names = new Map<string, string>();
  const adjusted: NameResult['adjusted'] = [];
  const taken = new Set<string>();

  for (const v of inputs) {
    const web = WEB_SYNTAX.exec(v.codeSyntax.WEB ?? '')?.[1];
    const slug = web ?? slugName(v.name);
    const wanted = slug || `--variable-${slugSegment(v.id.split(':').slice(-2).join('-')) || 'x'}`;
    let name = wanted;
    if (taken.has(name)) {
      const suffixed = `${wanted}--${slugSegment(v.collectionName).toLowerCase() || 'collection'}`;
      name = suffixed;
      for (let n = 2; taken.has(name); n++) { name = `${suffixed}-${n}`; }
      adjusted.push({ id: v.id, wanted, got: name, reason: 'collision' });
    } else if (!slug) {
      adjusted.push({ id: v.id, wanted: v.name, got: name, reason: 'unusable' });
    }
    taken.add(name);
    names.set(v.id, name);
  }
  return { names, adjusted };
}
