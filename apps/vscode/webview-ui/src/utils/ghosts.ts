// Highlight Token Chain — what happens to the tokens outside the chain.
//
// With the chain highlighted, every node outside it is either a *ghost* (drawn
// dim, still in place) or *hidden* (removed from view). "Hide ghosts" is the
// step from the first to the second: it takes the dim ones off the canvas too.

/** How faint a ghost is drawn. */
export const GHOST_OPACITY = 0.25;

export interface Ghosts {
  ghostIds:  Set<string> | null;
  hiddenIds: Set<string> | null;
}

/**
 * The same ghosting with every ghost promoted to hidden. Returns the input
 * untouched when there are no ghosts, so a no-op keeps its referential identity
 * and does not re-run the effects that depend on it.
 */
export function withGhostsHidden(ghosts: Ghosts): Ghosts {
  if (!ghosts.ghostIds || ghosts.ghostIds.size === 0) { return ghosts; }
  return {
    ghostIds:  new Set(),
    hiddenIds: new Set([...(ghosts.hiddenIds ?? []), ...ghosts.ghostIds]),
  };
}

/**
 * A column's order with the hidden nodes dropped, so the ones left stack from
 * the top with no holes where the ghosts used to be (VAR-131). React Flow's
 * `hidden` stops a node rendering but its slot is an absolute position, so the
 * gap stays until the order itself loses the node.
 *
 * Returns the input array untouched when nothing is hidden, keeping its
 * referential identity for callers that memoise on it.
 */
export function visibleOrder(orderedIds: string[], hiddenIds: Set<string> | null): string[] {
  if (!hiddenIds || hiddenIds.size === 0) { return orderedIds; }
  return orderedIds.filter(id => !hiddenIds.has(id));
}

/**
 * Where a drag lands when part of the column is hidden (VAR-131).
 *
 * The drop slot is measured against what the user can actually see, but the
 * stored order has to keep the hidden nodes so they come back in place once the
 * filter is off. The visible slot is therefore mapped back onto the full order:
 * the dragged id goes immediately before the visible node currently occupying
 * that slot, which leaves any hidden node anchored to the neighbour it follows.
 *
 *   stored  a [b] c [d] e      ([x] = hidden)
 *   visible a  c  e
 *   drop e above c  →  a [b] e c [d]
 *
 * With nothing hidden this is exactly "remove, then splice at slot".
 */
export function reorderWithHidden(
  fullOrder: string[],
  hiddenIds: Set<string> | null,
  draggedId: string,
  visibleSlot: number,
): string[] {
  return reorderBlockWithHidden(fullOrder, hiddenIds, [draggedId], visibleSlot);
}

/**
 * {@link reorderWithHidden} for a block of cards dragged together (VAR-193).
 *
 * The block lands contiguously, in the order given, at the visible slot. A
 * block that was scattered through the column (cards 1 and 3 of a selection)
 * is gathered by the drop.
 */
export function reorderBlockWithHidden(
  fullOrder: string[],
  hiddenIds: Set<string> | null,
  blockIds: readonly string[],
  visibleSlot: number,
): string[] {
  const inBlock       = new Set(blockIds);
  const others        = fullOrder.filter(id => !inBlock.has(id));
  const visibleOthers = visibleOrder(others, hiddenIds);

  // Nothing else on screen means the drop says nothing about where the block
  // belongs among the hidden ones, so it stays where its first card was rather
  // than guessing (which would silently move it past them).
  if (visibleOthers.length === 0) {
    const first = fullOrder.findIndex(id => inBlock.has(id));
    const at    = first < 0 ? others.length : fullOrder.slice(0, first).filter(id => !inBlock.has(id)).length;
    const next  = [...others];
    next.splice(at, 0, ...blockIds);
    // Already in that order: hand back the same array, so a no-op drop keeps
    // its identity for callers that memoise on it.
    return next.length === fullOrder.length && next.every((id, i) => id === fullOrder[i]) ? fullOrder : next;
  }

  let insertAt: number;
  if (visibleSlot >= visibleOthers.length) {
    // Dropped past the last visible card: sit after it, ahead of any trailing
    // hidden nodes, so the order reads the same once they reappear.
    insertAt = others.indexOf(visibleOthers[visibleOthers.length - 1]) + 1;
  } else {
    insertAt = others.indexOf(visibleOthers[Math.max(0, visibleSlot)]);
  }

  const next = [...others];
  next.splice(insertAt, 0, ...blockIds);
  return next;
}
