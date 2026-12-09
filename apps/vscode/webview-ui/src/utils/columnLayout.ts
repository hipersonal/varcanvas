// Column geometry — where each column sits horizontally, and where the
// converter nodes in a column of their own sit vertically.
//
// Columns are an ordered list of records (`src/lib/columns.ts`), tier columns
// and the converter column alike. Each is its width wide, with the same gutter
// after it, so a column has no special room made for it: it is simply there.
//
// Vertically a column is a flat ordered list of node ids (tokens, collections,
// composites). Each node takes a slot — its card's height plus a gap — and every
// position, drop target and drag preview is derived from those slots here, so
// the canvas, its drag handlers and the node cards all share one set of numbers.
//
// Pure — no React, no xyflow, no refs — so the arithmetic is testable without
// the canvas, and portable (VAR-115).

import type { ColumnKind, ColumnRecord } from '../../../src/lib/columns';
import { sortColumns } from '../../../src/lib/columns';
import type { CollectionEntry, SortMode, TokenEntry } from '../types';
import { TYPE_ORDER } from './columnOrder';
import { layoutColumn, type GroupBlock, type Grouping } from './columnRows';
import { compositeOf } from './composites';
import { visibleOrder } from './ghosts';
import { resolveEntryColor } from './tokenColor';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Column pitch before any resizing: card width plus gutter. */
export const COL_WIDTH         = 320;
/** Slot height of an ordinary token card (card ~58px + gap). */
export const ROW_HEIGHT        = 74;
/** Where a column header's top edge sits, in canvas px: 55px tall, 18px above the top "+" button. */
export const COL_LABEL_Y       = -110;

export const CARD_WIDTH_DEFAULT = 240;
export const CARD_WIDTH_MIN     = 200;
export const CARD_WIDTH_MAX     = 480;
/** A collapsed column's width: its header's icons and its title on their side, and nothing else. */
export const COLUMN_COLLAPSED_W = 40;
/** The converter column is narrower than a tier: its nodes are compact. */
export const CONVERTER_W_MIN    = 140;
/** Space between two columns' cards, which stays fixed while a card is resized. */
export const COL_GUTTER         = COL_WIDTH - CARD_WIDTH_DEFAULT;

// Collection card geometry. CollectionNode draws these same numbers, so it
// imports them from here — change one place, not two.
//   Collapsed: header(54) + card border(2) = 56. A shade strip (border + strip =
//              +5) renders only when the set resolves more than one colour.
//   Expanded:  header + card border + row-list border(1) = 57, then a flat 22px
//              per row (each row's own border sits inside its 22px), plus the
//              scope label row (22 + 1px border) on a scoped card (VAR-168).
export const COLL_HEADER_H       = 54;
export const COLL_CARD_BORDER_W  = 1;
export const COLL_ROW_LIST_BORDER_W = 1;
export const COLL_EXPANDED_ROW   = 22;
export const COLL_SCOPE_LABEL_H  = 23;
export const COLL_STRIP_H        = 5;
export const COLL_BASE_H         = COLL_HEADER_H + 2 * COLL_CARD_BORDER_W;
export const COLL_EXPANDED_BASE  = COLL_BASE_H + COLL_ROW_LIST_BORDER_W;
/** Gap below a collection card. */
export const COLL_GAP            = 16;

// Composite card geometry (CompositeNode draws the same numbers).
export const COMPOSITE_HEADER_MIN = 36;
export const COMPOSITE_ROW_H      = 31;
export const COMPOSITE_PAD        = 8;
/** Gap under a composite card, matching the ordinary card's slot (ROW_HEIGHT = card + this). */
export const COMPOSITE_GAP        = 16;

/** Default width of the converter column; matches `ConverterNode`'s card. */
export const CONVERTER_W = 180;

export interface LayoutOptions {
  /** Card width of a tier column that has not been resized. */
  defaultWidth:   number;
  /** Width of the converter column that has not been resized. */
  converterWidth: number;
  /** The gap after every column. */
  gutter:         number;
}

export interface ColumnBox {
  id:    string;
  kind:  ColumnKind;
  x:     number;
  width: number;
  /** Folded to its strip: nothing is drawn under the header. */
  collapsed?: boolean;
}

export interface ColumnsLayout {
  /** Every column, left to right. */
  boxes: ColumnBox[];
  /** x of each tier column by level — what the token cards are placed by. */
  tierX: number[];
}

export function layoutColumns(cols: readonly ColumnRecord[], opts: LayoutOptions): ColumnsLayout {
  const boxes: ColumnBox[] = [];
  const tierX: number[] = [];
  let x = 0;
  for (const c of sortColumns(cols)) {
    const width = c.collapsed ? COLUMN_COLLAPSED_W : c.width ?? (c.kind === 'converters' ? opts.converterWidth : opts.defaultWidth);
    boxes.push({ id: c.id, kind: c.kind, x, width, ...(c.collapsed ? { collapsed: true } : {}) });
    if (c.kind === 'tier') { tierX.push(x); }
    x += width + opts.gutter;
  }
  return { boxes, tierX };
}

/** Where each of a row of equal columns starts when some are collapsed (the Figma plugin's: one column per collection). */
export function columnStarts(collapsed: readonly boolean[], opts: Pick<LayoutOptions, 'defaultWidth' | 'gutter'>): number[] {
  const starts: number[] = [];
  let x = 0;
  for (const folded of collapsed) {
    starts.push(x);
    x += (folded ? COLUMN_COLLAPSED_W : opts.defaultWidth) + opts.gutter;
  }
  return starts;
}

/**
 * Vertical positions for converter nodes that each want to sit level with their
 * output set. A column is one lane, so two outputs at the same height in
 * different tiers would put two nodes on top of each other: each node is moved
 * down just far enough to clear the one above it.
 */
export function stackConverters(
  wanted: ReadonlyArray<{ id: string; y: number }>,
  slot: number,
): Map<string, number> {
  const out = new Map<string, number>();
  let floor = -Infinity;
  for (const w of [...wanted].sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : 1))) {
    const y = Math.max(w.y, floor);
    out.set(w.id, y);
    floor = y + slot;
  }
  return out;
}

// ── Composite card height ─────────────────────────────────────────────────────

/** Height a composite card occupies, for the column layout to place the next node. */
export function compositeHeight(
  data: { parts: readonly unknown[]; expanded?: boolean; modeLabel?: string },
): number {
  const padding = COMPOSITE_PAD * 2;
  if (data.expanded === false || data.parts.length === 0) { return padding + COMPOSITE_HEADER_MIN; }
  const subtitle = data.modeLabel ? 22 : 0;
  return padding + COMPOSITE_HEADER_MIN + COMPOSITE_PAD + subtitle + data.parts.length * COMPOSITE_ROW_H;
}

// ── Vertical slots ────────────────────────────────────────────────────────────
//
// A column is a flat ordered list of node ids. Each node consumes a "slot" whose
// height equals its rendered card size + gap. All position derivation goes
// through these functions so the drag handlers and the node-build effect agree.

const NO_IDS: ReadonlySet<string> = new Set();

/**
 * Rendered height of a collection card (does not include the gap after it).
 * `hasStrip`      = the collection resolves >1 colour, so the shade strip renders.
 * `hasScopeLabel` = the card names its scope (VAR-168), adding a row when expanded.
 */
export function collHeight(
  tokenCount: number,
  expanded: boolean,
  hasStrip: boolean,
  hasScopeLabel: boolean,
): number {
  if (!expanded) { return COLL_BASE_H + (hasStrip ? COLL_STRIP_H : 0); }
  return COLL_EXPANDED_BASE + (hasScopeLabel ? COLL_SCOPE_LABEL_H : 0) + tokenCount * COLL_EXPANDED_ROW;
}

/** Vertical space consumed by one node in the column (card height + gap). */
export function slotHeight(
  nodeId: string,
  collectionMap: Map<string, CollectionEntry>,
  expandedCollections: Set<string>,
  tokenMap: Map<string, TokenEntry>,
  collapsedComposites: ReadonlySet<string> = NO_IDS,
): number {
  const coll = collectionMap.get(nodeId);
  if (!coll) {
    // A composite (shadow, font) is as tall as its parameter rows (VAR-160/159).
    const token = tokenMap.get(nodeId);
    const model = token ? compositeOf(token) : null;
    if (model) {
      return compositeHeight({ parts: model.parts, expanded: !collapsedComposites.has(nodeId) }) + COMPOSITE_GAP;
    }
    // A token grouped as a set of its variants (ModeSetNode) folds like a set.
    if (token?.modeSet) {
      const colored = token.modeSet.members.filter(m => resolveEntryColor(m.token, tokenMap)).length;
      return collHeight(token.modeSet.members.length, expandedCollections.has(nodeId), colored > 1, false) + COLL_GAP;
    }
    // An ordinary token: one row, and one more for each variant drawn under it.
    return ROW_HEIGHT * (1 + (token?.variants?.length ?? 0));
  }
  // Must mirror CollectionNode's own `colors.length > 1` check — the shade
  // strip only renders when >1 member resolves to an actual colour, regardless
  // of the collection's declared `type`.
  const colorCount = coll.tokens.reduce((n, t) => n + (resolveEntryColor(t, tokenMap) ? 1 : 0), 0);
  const hasStrip   = colorCount > 1;
  const expanded   = expandedCollections.has(nodeId);
  return collHeight(coll.tokens.length, expanded, hasStrip, expanded && !!coll.scopeLabel) + COLL_GAP;
}

/** Convert an ordered ID list into a { id → y } position map. */
export function deriveYPositions(
  orderedIds: string[],
  collectionMap: Map<string, CollectionEntry>,
  expandedCollections: Set<string>,
  tokenMap: Map<string, TokenEntry>,
  collapsedComposites: ReadonlySet<string> = NO_IDS,
): Map<string, number> {
  const out = new Map<string, number>();
  let y = 0;
  for (const id of orderedIds) {
    out.set(id, y);
    y += slotHeight(id, collectionMap, expandedCollections, tokenMap, collapsedComposites);
  }
  return out;
}

/** Insertion index for a node dragged to `dragY`, using variable-height midpoints. */
export function findSlot(
  dragY: number,
  othersOrder: string[],
  collectionMap: Map<string, CollectionEntry>,
  expandedCollections: Set<string>,
  tokenMap: Map<string, TokenEntry>,
  collapsedComposites: ReadonlySet<string> = NO_IDS,
): number {
  let y = 0;
  for (let i = 0; i < othersOrder.length; i++) {
    const h = slotHeight(othersOrder[i], collectionMap, expandedCollections, tokenMap, collapsedComposites);
    if (dragY < y + h / 2) { return i; }
    y += h;
  }
  return othersOrder.length;
}

/** The part of a canvas node the hit test reads. */
export interface PlacedNode {
  id:       string;
  type?:    string;
  position: { x: number; y: number };
  data:     unknown;
}

/**
 * Alt-drag-to-collection hit test: which collection node (if any) currently
 * rendered contains `point` (canvas coordinates — node `.position` is already
 * in this space, so no viewport/zoom conversion is needed). Card width comes
 * from the node's own resolved `data.cardWidth` (set during the sync effect,
 * follows column resize); height reuses the same `slotHeight` math the
 * layout itself uses, minus the trailing gap so the box matches the card.
 */
export function findDropCollectionId(
  point: { x: number; y: number },
  nds: readonly PlacedNode[],
  collectionMap: Map<string, CollectionEntry>,
  expandedCollections: Set<string>,
  tokenMap: Map<string, TokenEntry>,
): string | null {
  for (const n of nds) {
    if (n.type !== 'collectionNode' || !collectionMap.has(n.id)) { continue; }
    const w = (n.data as { cardWidth?: number }).cardWidth ?? CARD_WIDTH_DEFAULT;
    const h = slotHeight(n.id, collectionMap, expandedCollections, tokenMap) - COLL_GAP;
    const x0 = n.position.x;
    const y0 = n.position.y;
    if (point.x >= x0 && point.x <= x0 + w && point.y >= y0 && point.y <= y0 + h) {
      return n.id;
    }
  }
  return null;
}

/**
 * Put the cards drawn for a token's variants back under the token's own card, one
 * row each. They are nodes in their own right, but they have no place in a column's
 * order, so whenever the token's card has been moved (a drag, a re-layout) they are
 * set from where it now is.
 */
export function followVariantCards<N extends PlacedNode>(nodes: readonly N[]): N[] {
  const at = new Map(nodes.map(n => [n.id, n.position] as const));
  return nodes.map(n => {
    const d = n.data as { variantOf?: string; variantIndex?: number } | undefined;
    if (d?.variantOf === undefined) { return n; }
    const base = at.get(d.variantOf);
    return base ? { ...n, position: { x: base.x, y: base.y + ((d.variantIndex ?? 0) + 1) * ROW_HEIGHT } } : n;
  });
}

/** What the slot arithmetic needs to know about the graph. */
export interface SlotContext {
  collectionMap:       Map<string, CollectionEntry>;
  expandedCollections: Set<string>;
  tokenMap:            Map<string, TokenEntry>;
  collapsedComposites?: ReadonlySet<string>;
}

/**
 * y for every node of every column, stacked from the top. Hidden nodes drop out
 * of each order first (VAR-131) so "hide ghosts" closes the gaps instead of
 * leaving holes; the stored orders are untouched, so un-hiding restores every slot.
 */
export function layoutYPositions(
  maxLevel: number,
  orderOf: (level: number) => string[],
  hiddenIds: Set<string> | null,
  ctx: SlotContext,
): Map<string, number> {
  const yPositions = new Map<string, number>();
  for (let level = 0; level <= maxLevel; level++) {
    const order = visibleOrder(orderOf(level), hiddenIds);
    for (const [id, y] of deriveYPositions(order, ctx.collectionMap, ctx.expandedCollections, ctx.tokenMap, ctx.collapsedComposites)) {
      yPositions.set(id, y);
    }
  }
  return yPositions;
}

/**
 * {@link layoutYPositions} for columns drawn as file groups (VAR-127): the same stacking,
 * with a label row and close around each file's cards, and the groups themselves (where
 * each panel sits and how tall it is) for the canvas to draw. A level `groupingOf` has no
 * answer for is a plain stack.
 */
export function layoutColumnsWithGroups(
  maxLevel: number,
  orderOf: (level: number) => string[],
  hiddenIds: Set<string> | null,
  ctx: SlotContext,
  groupingOf: (level: number) => Grouping | undefined,
): { y: Map<string, number>; groups: Map<number, GroupBlock[]> } {
  const y = new Map<string, number>();
  const groups = new Map<number, GroupBlock[]>();
  const slot = (id: string) => slotHeight(id, ctx.collectionMap, ctx.expandedCollections, ctx.tokenMap, ctx.collapsedComposites);
  for (let level = 0; level <= maxLevel; level++) {
    const laid = layoutColumn(visibleOrder(orderOf(level), hiddenIds), slot, groupingOf(level));
    for (const [id, at] of laid.y) { y.set(id, at); }
    groups.set(level, laid.groups);
  }
  return { y, groups };
}

/**
 * Bottom of each column — drives where the lower "+ New token" button sits.
 * Hidden nodes leave the column (VAR-131), so the button follows the last
 * *visible* card. Summed per node rather than counted: a composite card
 * (VAR-160) is taller than a row. An empty column still reserves one row.
 */
export function columnBottoms(
  maxLevel: number,
  individuals: readonly TokenEntry[],
  collections: readonly CollectionEntry[],
  hiddenIds: ReadonlySet<string> | null | undefined,
  ctx: SlotContext,
): Map<number, number> {
  const map = new Map<number, number>();
  for (let level = 0; level <= maxLevel; level++) { map.set(level, ROW_HEIGHT); }
  for (let level = 0; level <= maxLevel; level++) {
    let y = 0;
    for (const t of individuals.filter(t => t.level === level && !hiddenIds?.has(t.name))) {
      y += slotHeight(t.name, ctx.collectionMap, ctx.expandedCollections, ctx.tokenMap, ctx.collapsedComposites);
    }
    for (const c of collections.filter(c => c.level === level && !hiddenIds?.has(c.id))) {
      y += slotHeight(c.id, ctx.collectionMap, ctx.expandedCollections, ctx.tokenMap);
    }
    if (y > 0) { map.set(level, Math.max(map.get(level)!, y)); }
  }
  return map;
}

/**
 * Top edge of a card added at the bottom of a column, e.g. a token being
 * created: just under the last visible card, or the top of an empty column
 * (which `columnBottoms` reserves a row for, but where nothing sits yet).
 */
export function newCardTop(
  level: number,
  individuals: readonly TokenEntry[],
  collections: readonly CollectionEntry[],
  hiddenIds: ReadonlySet<string> | null | undefined,
  ctx: SlotContext,
): number {
  const has = individuals.some(t => t.level === level && !hiddenIds?.has(t.name))
    || collections.some(c => c.level === level && !hiddenIds?.has(c.id));
  return has ? columnBottoms(level, individuals, collections, hiddenIds, ctx).get(level) ?? 0 : 0;
}

/**
 * Where a graph's tokens sit before the canvas has measured anything: one
 * ROW_HEIGHT slot per token, in the order the column's sort mode gives. Seeds
 * the first render; the layout effect replaces it with the real slot arithmetic.
 */
export function seedPositions(
  tokens: readonly TokenEntry[],
  columnOrder: Map<number, string[]>,
  sortModeOf: (level: number) => SortMode,
): Map<string, { x: number; y: number }> {
  const byLevel = new Map<number, TokenEntry[]>();
  for (const t of tokens) {
    if (!byLevel.has(t.level)) { byLevel.set(t.level, []); }
    byLevel.get(t.level)!.push(t);
  }

  for (const [level, arr] of byLevel.entries()) {
    const sortMode = sortModeOf(level);
    if (sortMode === 'alpha') {
      arr.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortMode === 'category') {
      arr.sort((a, b) => {
        const ta = TYPE_ORDER[a.type ?? ''] ?? 3;
        const tb = TYPE_ORDER[b.type ?? ''] ?? 3;
        return ta !== tb ? ta - tb : a.name.localeCompare(b.name);
      });
    } else {
      // 'explicit' — honour user-dragged order; keep source order for new tokens.
      const order = columnOrder.get(level);
      if (order) {
        arr.sort((a, b) => {
          const ia = order.indexOf(a.name);
          const ib = order.indexOf(b.name);
          if (ia === -1 && ib === -1) { return 0; }
          if (ia === -1) { return 1; }
          if (ib === -1) { return -1; }
          return ia - ib;
        });
      }
    }
  }

  const out = new Map<string, { x: number; y: number }>();
  for (const t of tokens) {
    out.set(t.name, { x: t.level * COL_WIDTH, y: byLevel.get(t.level)!.indexOf(t) * ROW_HEIGHT });
  }
  return out;
}

// ── Sideways drags ────────────────────────────────────────────────────────────

/**
 * Which column a card dropped at `x` belongs to, or undefined while the drag
 * has not travelled far enough to mean anything.
 *
 * `homeX` is where the card sits at rest, so the test is on distance actually
 * travelled rather than on absolute position — dragging a wide column's card
 * 30px must not land it in the neighbour just because the columns are narrow.
 */
export function columnAtX(
  x: number,
  homeX: number,
  colX: number[],
  maxLevel: number,
  tolerance: number,
): number | undefined {
  if (Math.abs(x - homeX) < tolerance) { return undefined; }
  let best = 0;
  let bestDist = Infinity;
  for (let level = 0; level <= maxLevel; level++) {
    const dist = Math.abs((colX[level] ?? level * COL_WIDTH) - x);
    if (dist < bestDist) { bestDist = dist; best = level; }
  }
  return best;
}
