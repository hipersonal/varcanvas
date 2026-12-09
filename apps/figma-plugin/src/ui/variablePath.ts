// How the canvas names a variable to a person: `collection/group/variable`, the way Figma lays it out.
// The CSS name (`--colors-blue-500`) is only how cards are told apart, so it is never shown.

import type { TokenEntry } from '@varcanvas/ui/types';
import { aliasTarget } from '../shared/variableValues';

type Named = Pick<TokenEntry, 'name' | 'file' | 'jsonPath'>;

/**
 * The variable's collection, its groups and its name. A graph read from Figma carries its groups in
 * `jsonPath`; the sample graph has none, so its name (less the dashes) stands for them.
 */
export function pathOf(t: Named): string {
  return [t.file, ...(t.jsonPath ?? [t.name.replace(/^--/, '')])].join('/');
}

/** Every variable's path by CSS name, for the ones a card links to. */
export function pathsByName(tokens: readonly Named[]): ReadonlyMap<string, string> {
  return new Map(tokens.map(t => [t.name, pathOf(t)]));
}

/** A link as a card shows it: `→ collection/group/variable`. What is not a link is the value as it is. */
export function valueShown(t: Pick<TokenEntry, 'rawValue' | 'refs'>, paths: ReadonlyMap<string, string>): string {
  const target = aliasTarget(t.rawValue);
  return target ? `→ ${paths.get(target) ?? target.replace(/^--/, '')}` : t.rawValue;
}

/**
 * What the members of a set have in common, as a name: their paths up to where they part, less a trailing
 * separator (`Primitives/space-1` and `Primitives/space-2` share `Primitives/space`).
 */
export function commonPath(paths: readonly string[]): string {
  if (paths.length === 0) { return ''; }
  let end = paths[0].length;
  for (const p of paths.slice(1)) {
    let i = 0;
    while (i < end && i < p.length && paths[0][i] === p[i]) { i++; }
    end = i;
  }
  return paths[0].slice(0, end).replace(/[-_/\s]+$/, '');
}
