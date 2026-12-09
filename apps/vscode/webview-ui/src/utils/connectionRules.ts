// What may be joined to what on the canvas.
//
// Connectors come in two hierarchies (Figma `Connector`): a Set diamond stands
// for a whole set, a Single circle for one token — a lone token, or one member
// of a set. A line joins like to like: diamond to diamond, circle to circle.
//
// A collapsed set still has its members' circles underneath, so lines between
// its members and a lone token are drawn leaving from its diamond. They can be
// displayed there, but never made there: the circles are inert while the set is
// collapsed, and dragging from a diamond means "this set", not "its members".

import type { ConnectorHierarchy } from '../components/Connector';

export interface ConnectorEnd {
  /** React Flow node type: `collectionNode`, `converterNode`, … */
  nodeType: string | undefined;
  /** The handle's id; `null` for a handle with none. */
  handleId: string | null | undefined;
}

/** Ids of a set's own connectors. Member connectors carry the token name, which starts with `--`. */
const SET_HANDLE_IDS: ReadonlySet<string> = new Set(['source', 'target']);

export function connectorHierarchy({ nodeType, handleId }: ConnectorEnd): ConnectorHierarchy {
  if (nodeType === 'converterNode') { return 'set'; }
  if (nodeType === 'collectionNode' && handleId != null && SET_HANDLE_IDS.has(handleId)) { return 'set'; }
  return 'single';
}

/**
 * Whether a line may be drawn between two connectors by hand. `from` is the
 * end with the source connector, `to` the one with the target.
 *
 * A set's diamond may be dropped on a converter's diamond, which attaches that
 * set to that end of the converter. Two converters never join, and a converter
 * is made from the "+" menu, not by dragging.
 */
export function canJoin(from: ConnectorEnd, to: ConnectorEnd): boolean {
  const fromConverter = from.nodeType === 'converterNode';
  const toConverter   = to.nodeType === 'converterNode';
  if (fromConverter && toConverter) { return false; }
  if (fromConverter || toConverter) {
    const set = fromConverter ? to : from;
    return set.nodeType === 'collectionNode' && connectorHierarchy(set) === 'set';
  }
  // A seed (VAR-33): a token's connector, onto the input of a set it generates.
  if (isSetInput(to) && connectorHierarchy(from) === 'single') { return true; }
  return connectorHierarchy(from) === connectorHierarchy(to);
}

/** A set's own input connector — the diamond on its left. */
export function isSetInput(end: ConnectorEnd): boolean {
  return end.nodeType === 'collectionNode' && end.handleId === 'target';
}

/**
 * Joining two sets pairs their members in order. When the counts differ, only
 * as many are paired as the shorter set has — 5 into 10 feeds the first 5 of
 * the target, 10 into 5 reads the first 5 of the source.
 */
export function pairSetMembers<T>(from: readonly T[], to: readonly T[]): Array<{ from: T; to: T }> {
  const n = Math.min(from.length, to.length);
  return Array.from({ length: n }, (_, i) => ({ from: from[i], to: to[i] }));
}
