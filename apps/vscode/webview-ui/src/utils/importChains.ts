// VAR-172: which file groups to join with an @import line, and from which side.
//
// The host reports every @import between workspace files. Only files with a group
// on the canvas can be drawn, so a file that only gathers others (an `index.css`
// of imports, with no tokens of its own) is passed through: whoever imports it is
// joined straight to what it imports, and the line says which files it went by.
//
// A file can have a group in several columns. Each import is drawn once, between
// the two groups closest to each other: in the same column where both files have
// one, else in the nearest columns. Pure, so the choice is tested without a canvas.

import type { Edge } from '@xyflow/react';
import type { ImportEdge } from '../../../src/lib/importGraph';
import { EDGE_Z } from './buildEdges';

export interface DrawnImport extends ImportEdge {
  /** Files without a group that the chain passes through, in order. */
  via: string[];
}

/** A file group on the canvas: its node, its column, and the file it stands for. */
export interface ChainGroup {
  id:    string;
  level: number;
  file:  string;
}

export type ImportChainData = {
  from: string;
  to:   string;
  via:  string[];
  layer?:      string;
  conditions?: string;
  /** Both groups are in one column: the line loops round the left of their brackets. */
  loop: boolean;
};

/** The connection points every file group carries for these lines. */
export const IMPORT_HANDLE = {
  outLeft:  'import-out-left',
  outRight: 'import-out-right',
  inLeft:   'import-in-left',
  inRight:  'import-in-right',
} as const;

/** The imports to draw, with undrawn files passed through. Each pair once; a file never imports itself. */
export function drawnImports(imports: readonly ImportEdge[], drawn: ReadonlySet<string>): DrawnImport[] {
  const from = new Map<string, ImportEdge[]>();
  for (const e of imports) { (from.get(e.from) ?? from.set(e.from, []).get(e.from)!).push(e); }

  const out: DrawnImport[] = [];
  const pairs = new Set<string>();
  const add = (first: ImportEdge, to: string, via: string[]) => {
    const key = `${first.from}\u0000${to}`;
    if (first.from === to || pairs.has(key)) { return; }
    pairs.add(key);
    out.push({
      from: first.from, to, via,
      ...(first.layer !== undefined ? { layer: first.layer } : {}),
      ...(first.conditions ? { conditions: first.conditions } : {}),
    });
  };

  for (const e of imports) {
    if (!drawn.has(e.from)) { continue; }
    if (drawn.has(e.to)) { add(e, e.to, []); continue; }
    // Through files with no group, to the drawn files beyond them.
    const seen = new Set<string>([e.from]);
    const walk = (file: string, via: string[]) => {
      if (seen.has(file)) { return; }
      seen.add(file);
      for (const next of from.get(file) ?? []) {
        if (drawn.has(next.to)) { add(e, next.to, [...via, file]); } else { walk(next.to, [...via, file]); }
      }
    };
    walk(e.to, []);
  }
  return out;
}

/** The line for each import, between the closest pair of groups of its two files. */
export function importChainEdges(imports: readonly DrawnImport[], groups: readonly ChainGroup[]): Edge<ImportChainData>[] {
  const byFile = new Map<string, ChainGroup[]>();
  for (const g of groups) { (byFile.get(g.file) ?? byFile.set(g.file, []).get(g.file)!).push(g); }

  return imports.flatMap(imp => {
    let best: [ChainGroup, ChainGroup] | undefined;
    const score = ([a, b]: [ChainGroup, ChainGroup]) => [Math.abs(a.level - b.level), Math.min(a.level, b.level)];
    for (const a of byFile.get(imp.from) ?? []) {
      for (const b of byFile.get(imp.to) ?? []) {
        const s = score([a, b]);
        const bs = best && score(best);
        if (!bs || s[0] < bs[0] || (s[0] === bs[0] && s[1] < bs[1])) { best = [a, b]; }
      }
    }
    if (!best) { return []; }
    const [a, b] = best;
    const loop = a.level === b.level;
    const [sourceHandle, targetHandle] = loop        ? [IMPORT_HANDLE.outLeft,  IMPORT_HANDLE.inLeft]
      : a.level < b.level                            ? [IMPORT_HANDLE.outRight, IMPORT_HANDLE.inLeft]
      :                                                [IMPORT_HANDLE.outLeft,  IMPORT_HANDLE.inRight];
    return [{
      id: `import:${imp.from}->${imp.to}`,
      type: 'importChain',
      source: a.id, target: b.id, sourceHandle, targetHandle,
      selectable: false, deletable: false, focusable: false,
      // The same layer as the lines between tokens: over the groups' panels, under the cards.
      zIndex: EDGE_Z,
      data: {
        from: imp.from, to: imp.to, via: imp.via, loop,
        ...(imp.layer !== undefined ? { layer: imp.layer } : {}),
        ...(imp.conditions ? { conditions: imp.conditions } : {}),
      },
    }];
  });
}
