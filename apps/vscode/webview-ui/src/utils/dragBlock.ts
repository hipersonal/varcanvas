// VAR-193: dragging a multi-selection moves it as one block.
//
// React Flow hands the drag handlers every node being dragged, not just the one
// under the pointer. These helpers turn that list into the block that lands in
// a column: who is in it, in what order, and where its top edge sits relative to
// the card the user is holding. Pure, so the arithmetic is testable without the
// canvas.

export interface DragMember {
  id:    string;
  level: number;
}

/**
 * The dragged cards that actually live in a column, in their current internal
 * order: by column, then by position within it. Anything not in a column's
 * order (a column label, a node dragged by accident) is not part of the block.
 */
export function orderBlock(
  dragged: readonly DragMember[],
  orders: ReadonlyMap<number, readonly string[]>,
): DragMember[] {
  const seen = new Set<string>();
  const members: Array<DragMember & { index: number }> = [];
  for (const m of dragged) {
    if (seen.has(m.id)) { continue; }
    const index = orders.get(m.level)?.indexOf(m.id) ?? -1;
    if (index < 0) { continue; }
    seen.add(m.id);
    members.push({ ...m, index });
  }
  members.sort((a, b) => a.level - b.level || a.index - b.index);
  return members.map(({ id, level }) => ({ id, level }));
}

/**
 * Which of the ordered members travel to the drop column.
 *
 * A sideways drop (a tier change) takes the whole selection to the column it
 * lands on, wherever each card started. A vertical drop only reorders the
 * selected cards of the column being dragged in; selected cards in other
 * columns are left where they are.
 */
export function splitBlock(
  ordered: readonly DragMember[],
  draggedLevel: number,
  sideways: boolean,
): { block: DragMember[]; untouched: DragMember[] } {
  if (sideways) { return { block: [...ordered], untouched: [] }; }
  return {
    block:     ordered.filter(m => m.level === draggedLevel),
    untouched: ordered.filter(m => m.level !== draggedLevel),
  };
}

/** Top edge of each member when the block is stacked contiguously from y = 0. */
export function stackTops(
  ids: readonly string[],
  heightOf: (id: string) => number,
): Map<string, number> {
  const out = new Map<string, number>();
  let y = 0;
  for (const id of ids) {
    out.set(id, y);
    y += heightOf(id);
  }
  return out;
}

/**
 * Where the block's top edge is, given the held card's y. The slot a block drops
 * into is judged by its top edge, just as a single card is by its own.
 */
export function blockTop(
  heldY: number,
  heldId: string,
  blockIds: readonly string[],
  heightOf: (id: string) => number,
): number {
  const held = stackTops(blockIds, heightOf).get(heldId) ?? 0;
  return Math.max(0, heldY - held);
}
