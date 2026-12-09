// File groups in a column's arithmetic (VAR-127, VAR-128, VAR-170).
//
// An Explicit column is the files laid end to end, so its cards fall into runs by the
// file that declares them. A run is drawn as a group: a label row, the cards, a close.
// A collapsed group is a single card-like row that stands for the cards it hides.
//
// This is the layout engine's view of that: where each card, and each group, sits in
// the column, and which group a drop lands in. Pure, so the arithmetic is tested
// without the canvas — collapsing a group moves the ones below it, and a dragged card
// has to know which file's group it is over.

/** The key of the group that holds sets whose members are declared in more than one file. */
export const MULTIPLE_FILES = '\u0000multiple-files';

/** Group header: 1px border + 8px padding + the 18px label row + 8px gap to the first card. */
export const FILE_GROUP_HEADER_H = 35;
/** The gap between a group and whatever follows it. */
export const FILE_GROUP_GAP = 16;
/** Group close: the panel's 1px bottom border, and the gap. */
export const FILE_GROUP_FOOTER_H = 1 + FILE_GROUP_GAP;
/** A collapsed group is one card-sized row (Figma `file-group-header-collapsed`) and a gap. */
export const FILE_GROUP_COLLAPSED_H = 36;
export const FILE_GROUP_COLLAPSED_SLOT = FILE_GROUP_COLLAPSED_H + 16;
/** The panel is wider than the cards it holds by this much on each side. */
export const FILE_GROUP_PAD_X = 9;

/** How a column is grouped. Absent, the column is a plain stack of cards. */
export interface Grouping {
  /** The group a card belongs to: its file, {@link MULTIPLE_FILES}, or undefined for a card that has none (it is not grouped). */
  fileOf(id: string): string | undefined;
  /** Whether the group is folded away. */
  isCollapsed(key: string): boolean;
}

/** One group as laid out. `ids` are the cards in it, folded or not. */
export interface GroupBlock {
  key:       string;
  ids:       string[];
  collapsed: boolean;
  /** Top of the group's panel, and its height from there. */
  top:       number;
  height:    number;
}

export interface ColumnLayout {
  /** y of every card. A card in a collapsed group sits at the group's top. */
  y:      Map<string, number>;
  groups: GroupBlock[];
  /** Where the column ends. */
  bottom: number;
}

/** Consecutive cards of one group. A card with no group is a run of its own. */
export function runsOf(order: readonly string[], fileOf: Grouping['fileOf']): Array<{ key: string | undefined; ids: string[] }> {
  const runs: Array<{ key: string | undefined; ids: string[] }> = [];
  for (const id of order) {
    const key = fileOf(id);
    const last = runs[runs.length - 1];
    if (last && key !== undefined && last.key === key) { last.ids.push(id); } else { runs.push({ key, ids: [id] }); }
  }
  return runs;
}

/**
 * Stack a column. `slot(id)` is the height a card takes, gap included, as the rest of
 * the layout measures it. A group adds its label row and close around its cards; a
 * collapsed one is one row and its cards add nothing.
 */
export function layoutColumn(order: readonly string[], slot: (id: string) => number, grouping?: Grouping): ColumnLayout {
  const y = new Map<string, number>();
  const groups: GroupBlock[] = [];
  let at = 0;

  if (!grouping) {
    for (const id of order) { y.set(id, at); at += slot(id); }
    return { y, groups, bottom: at };
  }

  for (const run of runsOf(order, grouping.fileOf)) {
    if (run.key === undefined) {
      for (const id of run.ids) { y.set(id, at); at += slot(id); }
      continue;
    }
    const collapsed = grouping.isCollapsed(run.key);
    if (collapsed) {
      for (const id of run.ids) { y.set(id, at); }
      groups.push({ key: run.key, ids: run.ids, collapsed, top: at, height: FILE_GROUP_COLLAPSED_H });
      at += FILE_GROUP_COLLAPSED_SLOT;
      continue;
    }
    const top = at;
    at += FILE_GROUP_HEADER_H;
    for (const id of run.ids) { y.set(id, at); at += slot(id); }
    // The last card's own gap is the panel's bottom padding; the border is the one pixel more.
    at += 1;
    groups.push({ key: run.key, ids: run.ids, collapsed, top, height: at - top });
    at += FILE_GROUP_GAP;
  }
  return { y, groups, bottom: at };
}

/** Where a dragged block would land in the column. */
export interface ColumnSlot {
  /** Index in the order, the block removed, that it goes in front of. */
  slot: number;
  /** The group it lands in, or undefined in a column that has none. */
  key?: string;
  /** Dropped on a folded group: it goes into that file, and the group opens. */
  intoCollapsed?: boolean;
}

/**
 * The slot for a block held at `dragY`, over `order` (the column without the block).
 * Across a group boundary the label row decides: in its upper half the block ends the
 * group above, in its lower half it starts this one. Over a folded group it goes into
 * that group, at its end.
 */
export function findColumnSlot(
  dragY: number, order: readonly string[], slot: (id: string) => number, grouping?: Grouping,
): ColumnSlot {
  if (!grouping) {
    let y = 0;
    for (let i = 0; i < order.length; i++) {
      const h = slot(order[i]);
      if (dragY < y + h / 2) { return { slot: i }; }
      y += h;
    }
    return { slot: order.length };
  }

  const layout = layoutColumn(order, slot, grouping);
  const indexOf = new Map(order.map((id, i) => [id, i] as const));
  const runs = runsOf(order, grouping.fileOf);
  let previous: { key: string | undefined; end: number } | undefined;

  for (const run of runs) {
    const first = indexOf.get(run.ids[0])!;
    const end   = first + run.ids.length;           // the slot after the run's last card
    if (run.key === undefined) {
      for (const id of run.ids) {
        const top = layout.y.get(id)!;
        if (dragY < top + slot(id) / 2) { return { slot: indexOf.get(id)! }; }
      }
      previous = { key: undefined, end };
      continue;
    }
    const block = layout.groups.find(g => g.key === run.key && g.ids[0] === run.ids[0])!;
    if (block.collapsed) {
      if (dragY < block.top + FILE_GROUP_COLLAPSED_SLOT) { return { slot: end, key: run.key, intoCollapsed: true }; }
      previous = { key: run.key, end };
      continue;
    }
    // The label row: its upper half still belongs to whatever is above.
    if (dragY < block.top + FILE_GROUP_HEADER_H) {
      if (dragY < block.top + FILE_GROUP_HEADER_H / 2 && previous?.key !== undefined) {
        return { slot: previous.end, key: previous.key };
      }
      return { slot: first, key: run.key };
    }
    for (const id of run.ids) {
      const top = layout.y.get(id)!;
      if (dragY < top + slot(id) / 2) { return { slot: indexOf.get(id)!, key: run.key }; }
    }
    // Below the last card's middle. This group's close and the gap after it are still this
    // group's: the next label row decides where the next group starts.
    previous = { key: run.key, end };
  }
  return previous ? { slot: order.length, ...(previous.key !== undefined ? { key: previous.key } : {}) } : { slot: 0 };
}

/**
 * The names a block lands next to, for the address of a move: the card above it, else
 * the one below it, among `order` with the block in at `slot`, and only those in the
 * group it lands in. `namesOf` gives the token names a card stands for (a set is all
 * its members, in order).
 */
export function neighboursOf(
  order: readonly string[], slot: number, key: string | undefined,
  fileOf: Grouping['fileOf'], namesOf: (id: string) => string[],
): { after?: string; before?: string } {
  const sameGroup = (id: string) => key === undefined || fileOf(id) === key;
  let above: string | undefined;
  for (let i = slot - 1; i >= 0 && sameGroup(order[i]); i--) {
    const names = namesOf(order[i]);
    if (names.length > 0) { above = names[names.length - 1]; break; }
  }
  let below: string | undefined;
  for (let i = slot; i < order.length && sameGroup(order[i]); i++) {
    const names = namesOf(order[i]);
    if (names.length > 0) { below = names[0]; break; }
  }
  return { ...(above ? { after: above } : {}), ...(below ? { before: below } : {}) };
}
