// The file's token graph, as the nodes and edges the shared canvas draws (VAR-208).
//
// This is the read-only counterpart of what the VS Code app does in its big layout
// effect, built from the same shared pieces so the two draw alike: columns by tier,
// each in its order, stacked by the same slot arithmetic; sets as set cards (one per
// mode, as VAR-168 has it); a token that differs by mode with its other modes under
// it, each marked with a chip (VAR-202); lines from `buildEdges`. What a person can do
// to a card (edit, drag, pick) is not here: writing back is VAR-210.
//
// One thing differs from the VS Code app: a column is a Figma collection (VAR-218), not a
// tier. The cards of a collection stand in its column, in the order the file lists the
// collections, and a collection with nothing in it is still a column.

import type { Connection, Edge, Node } from '@xyflow/react';
import type { Edit } from '../shared/protocol';
import type { SortMode, TokenEntry, TokenGraph } from '@varcanvas/ui/types';
import { buildEdges } from '@varcanvas/ui/utils/buildEdges';
import { buildColumnOrder } from '@varcanvas/ui/utils/columnOrder';
import { CARD_WIDTH_DEFAULT, COLL_GAP, COL_GUTTER, COL_LABEL_Y, COLUMN_COLLAPSED_W, columnStarts, layoutYPositions, ROW_HEIGHT, slotHeight } from '@varcanvas/ui/utils/columnLayout';
import { resolveColor, resolveEntryColor } from '@varcanvas/ui/utils/tokenColor';
import { buildTokenLookup } from '@varcanvas/ui/utils/tokenLookup';
import { onePerName, variantCardId, variantChipsOf, withVariantRows } from '@varcanvas/ui/utils/variantView';
import { GHOST_OPACITY } from '@varcanvas/ui/utils/ghosts';
import { buildVariants } from '@varcanvas/token-model/lib/variants';
import { setMatches, tokenMatches } from '@varcanvas/ui/utils/tokenSearch';
import type { CategoryId } from '@varcanvas/ui/utils/categories';
import { figmaCategoryOfToken, setInCategories, tokenInCategories } from './figmaCategories';
import { chainNames, type ChainFilter } from './chainGhosts';
import { pluginCopy } from './copy';
import type { AddData, ColumnHeaderData } from './columnNodes';
import { commonPath, pathOf, pathsByName, valueShown } from './variablePath';

export interface CanvasOptions {
  /** Ids of the set cards that are open. */
  expanded: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /**
   * Where an edit made on a card goes (VAR-210). Left out, the canvas is read-only: no card
   * opens for editing and no line can be drawn or cut.
   */
  onEdit?: (edit: Edit) => void;
  /**
   * The keyword search's terms (lower case; see `utils/tokenSearch.ts`, the same rules
   * as the VS Code app). Only matching cards are drawn. What a delete would leave
   * linking to nothing is still found in the whole file, so a hidden variable is never missed.
   */
  search?: readonly string[];
  /**
   * The categories picked in the sidebar: Figma's variable types (`figmaCategories.ts`). Only cards
   * in one of them are drawn, and a search narrows those further. None picked draws everything.
   */
  categories?: ReadonlySet<CategoryId>;
  /**
   * A "Create Token" button was pressed: the name of the collection it is on. Left out, there are no such
   * buttons, nor is there any in a column that a search or a category has narrowed.
   */
  /** `at` is where the button was clicked, for the menu of what to create. */
  onNewToken?: (collection: string, at: { x: number; y: number }) => void;
  /** The "Create Collection" button was pressed. Left out, there is no such button. */
  onNewCollection?: () => void;
  /** How each column is sorted, by collection name; a column not named here keeps the file's order. */
  sorts?: Readonly<Record<string, SortMode>>;
  onSort?: (collection: string, mode: SortMode) => void;
  /** The collections whose columns are folded to a strip: their cards, and the lines to them, are not drawn. */
  collapsed?: ReadonlySet<string>;
  /** A header's fold button was pressed: the name of its collection. Left out, there is no such button. */
  onToggleColumn?: (collection: string) => void;
  /** The theme the headers' menus open in. */
  theme?: 'light' | 'dark';
  /**
   * Highlight Token Chain: with cards isolated, what is outside their chain is drawn faint, or
   * left out (and the rest repacked, as a search does). No seeds, or left out, draws everything.
   */
  chain?: ChainFilter;
}

export interface Canvas {
  nodes: Node[];
  edges: Edge[];
  /** The edit a line drawn between two connectors stands for, or undefined when it joins nothing a variable can link to. */
  link(connection: Pick<Connection, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>): Edit | undefined;
  /** The variables whose value is a link to `name`, in any mode: what a delete would leave linking to nothing. */
  dependents(name: string): string[];
  /** What a person calls a variable: `collection/group/variable`. */
  pathOf(name: string): string;
  /** The category a variable is in (its Figma type), which "Remap as…" marks as the current one. */
  categoryOf(name: string): CategoryId | undefined;
  /**
   * Every variable of the file, in its base mode, set members included, whatever is drawn: what the preview
   * panel follows a link chain through. Worked out the first time it is asked for.
   */
  variables(): PanelVariable[];
}

/** A variable as the preview panel's link chain reads it. */
export interface PanelVariable {
  name: string;
  refs: string[];
  rawValue: string;
  /** Its collection, and its tier: what a card has, so the panel can take it as one. */
  file: string;
  level: number;
  /** `collection/group/variable`. */
  displayName: string;
  /** The colour it resolves to, when it is one. */
  sampleColor?: string;
}

const noop = () => {};

/** A Number variable is drawn as a number (Σ), whatever its name suggests to the CSS reading of it. */
const glyphOf = (t: { dtcgType?: string }): { glyph?: 'number' } =>
  (figmaCategoryOfToken(t) === 'numerical' ? { glyph: 'number' } : {});

/**
 * What a card will measure, before it has been drawn: its slot in the column less the gap under it.
 * Only the cards in view are drawn, so the rest are never measured, and React Flow will not frame
 * the canvas (fit on opening, the fit button, a change of filter) until every card has a size.
 * A card that is drawn is measured for real and replaces this.
 */
export const expectedSize = (height: number) => ({
  initialWidth: CARD_WIDTH_DEFAULT, initialHeight: height,
  measured: { width: CARD_WIDTH_DEFAULT, height },
});
export const CARD_SIZE = expectedSize(ROW_HEIGHT - COLL_GAP);
const NO_CATEGORIES: ReadonlySet<CategoryId> = new Set();
const NO_SORTS: Readonly<Record<string, SortMode>> = {};
const NO_COLLAPSED: ReadonlySet<string> = new Set();
/**
 * A header, or a button, is a node that can be neither selected nor dragged, and React Flow gives such a node no
 * pointer events at all: a press on it falls through to the canvas behind, and a click on "Create Collection"
 * was a pan. The node is made to take the pointer back; what is inside it still says `nopan`.
 */
const TAKES_CLICKS = { pointerEvents: 'all' } as const;

/** ColumnHeader: 38px of content and 8px of padding above and below (App.tsx's HEADER_HEIGHT in the VS Code app). */
const HEADER_H = 54;
/** What a collapsed header will measure: its actions, its icons and a short title, stacked. Only a guess, until it is drawn. */
const COLLAPSED_HEADER_H = 180;
/** A "Create Token" button is one line of body text tall (NewTokenButton's height). */
const NEW_TOKEN_H = 21;
/** The top button sits a gap above the first card, as in the VS Code app. */
const NEW_TOKEN_TOP_Y = -(NEW_TOKEN_H + COLL_GAP);
/** The "Create Collection" column is at least this tall, so it can be seen and hit when the columns are short or none. */
const NEW_COLLECTION_MIN_H = 480;

/** A graph with more than one mode has one row per token and mode; with none picked they all show. */
const isThemed = (graph: TokenGraph): boolean => (graph.themes?.length ?? 0) > 1;

/**
 * Figma gives every variable a value in every mode, so most have the same one in each.
 * A second card that says what the first already says is noise, so a mode is drawn
 * only where it differs. (A CSS override is something somebody wrote, and stays.)
 */
function withoutRepeats(tokens: TokenEntry[]): TokenEntry[] {
  return tokens.map(t => {
    const differing = t.variants?.filter(v => v.rawValue !== t.rawValue);
    if (!t.variants || differing!.length === t.variants.length) { return t; }
    const { variants: _all, ...rest } = t;
    return differing!.length > 0 ? { ...rest, variants: differing } : rest;
  });
}

export function graphToCanvas(graph: TokenGraph, opts: CanvasOptions): Canvas {
  const themed = isThemed(graph);
  const defaultTheme = graph.defaultTheme;

  // Sets draw their own members; what is left is drawn card by card.
  const members = new Set(graph.collections.flatMap(c => c.tokens.map(t => t.name)));
  const allRows = (themed ? onePerName(graph.tokens, defaultTheme) : graph.tokens).filter(t => !members.has(t.name));
  const allTokens = themed ? withoutRepeats(withVariantRows(allRows, new Set(), defaultTheme)) : allRows;

  // Variables are named by their path, so that is what a search reads as well as the value.
  const paths = pathsByName([...graph.tokens, ...graph.collections.flatMap(c => c.tokens)]);
  const inPath = (t: TokenEntry, terms: readonly string[]) => terms.some(q => (paths.get(t.name) ?? '').toLowerCase().includes(q));
  // A search keeps a card when any of its terms matches it, in any mode; a set, by its label or any member.
  const terms = opts.search ?? [];
  const found = terms.length > 0 ? new Set(graph.tokens.filter(t => tokenMatches(t, terms) || inPath(t, terms)).map(t => t.name)) : undefined;
  const categories = opts.categories ?? NO_CATEGORIES;
  // A card stands in the column of the collection it is in (`fileIndex` is the collection's place in the file).
  const columnOf = (t: TokenEntry) => t.fileIndex ?? Math.max(0, graph.files.indexOf(t.file));
  // `level` is the column here, but a card reads its own `level` as how far it is from a plain value (above 0 is a
  // link, drawn as "→ name" and coloured by tier), so the depth the graph gave it is kept as `tier`.
  type Placed = TokenEntry & { tier?: number };
  const asCard = (e: Placed): TokenEntry => ({ ...e, level: e.tier ?? e.level });
  const inColumn = (t: TokenEntry): Placed => ({
    ...t, level: columnOf(t), tier: t.level,
    ...(t.variants ? { variants: t.variants.map(v => ({ ...v, level: columnOf(v), tier: v.level })) } : {}),
  });
  // A folded column draws no cards, so none is made for it: the lines to them go too, as a search's do.
  const folded = opts.collapsed ?? NO_COLLAPSED;
  const isFolded = (level: number) => folded.has(graph.files[level] ?? '');
  const shownTokens = allTokens.filter(t => (!found || found.has(t.name)) && tokenInCategories(t, categories)).map(inColumn)
    .filter(t => !isFolded(t.level));
  const shownSets = graph.collections
    .filter(c => (terms.length === 0 || setMatches(c, terms) || c.tokens.some(t => inPath(t, terms))) && setInCategories(c, categories))
    .map(c => ({ ...c, level: c.tokens[0] ? columnOf(c.tokens[0]) : 0 }))
    .filter(c => !isFolded(c.level));

  // Highlight Token Chain: a ghost is a card (or a set) none of whose variables is in the chain.
  const chain = opts.chain ? chainNames(graph.tokens, graph.collections, opts.chain.seeds) : undefined;
  const inChain = (t: TokenEntry) => !chain || chain.has(t.name);
  const setInChain = (c: { tokens: readonly TokenEntry[] }) => !chain || c.tokens.some(inChain);
  const hidingGhosts = !!chain && !!opts.chain?.hideGhosts;
  const ghosted = (inside: boolean) => !!chain && !inside;
  /** A ghost is faint, and cannot take a click once the isolation is locked. */
  const ghostStyle = (inside: boolean) => (ghosted(inside)
    ? { style: { opacity: GHOST_OPACITY, ...(opts.chain?.locked ? { pointerEvents: 'none' as const } : {}) } }
    : {});
  const tokens = shownTokens.filter(t => !hidingGhosts || inChain(t));
  const collections = shownSets.filter(c => !hidingGhosts || setInChain(c));
  const filtered = terms.length > 0 || categories.size > 0 || hidingGhosts;

  const variants = themed
    ? buildVariants({
        themeInfo: graph.themeInfo, defaultTheme,
        decls: [...graph.tokens, ...collections.flatMap(c => c.tokens)],
      })
    : [];
  const chipsOf = (d: TokenEntry, hasSiblings: boolean) =>
    themed && hasSiblings ? variantChipsOf(d, variants, defaultTheme) : undefined;

  // Colours are followed through the whole file, not only through what a search leaves on the canvas.
  const tokenMap = buildTokenLookup({ tokens: allTokens, collections: graph.collections }, graph);
  const collectionMap = new Map(collections.map(c => [c.id, c]));

  // ── Where everything goes ─────────────────────────────────────────────────
  const names = graph.files;
  const maxLevel = Math.max(0, names.length - 1, ...tokens.map(t => t.level), ...collections.map(c => c.level));
  const sorts = opts.sorts ?? NO_SORTS;
  const orders = new Map<number, string[]>();
  for (let level = 0; level <= maxLevel; level++) {
    orders.set(level, buildColumnOrder(
      tokens.filter(t => t.level === level),
      collections.filter(c => c.level === level).map(c => c.id),
      [], sorts[names[level] ?? ''] ?? 'explicit',
    ));
  }
  const y = layoutYPositions(maxLevel, level => orders.get(level) ?? [], null, {
    collectionMap, expandedCollections: new Set(opts.expanded), tokenMap,
  });
  // Where each column starts: a folded one is a strip, and the ones after it move up to it. One more, for "Create Collection".
  const starts = columnStarts([...names.map(n => folded.has(n)), false], { defaultWidth: CARD_WIDTH_DEFAULT, gutter: COL_GUTTER });
  const x = (level: number) => starts[level] ?? starts[starts.length - 1];

  // ── Nodes ─────────────────────────────────────────────────────────────────
  const nodes: Node[] = [];
  const { onEdit } = opts;
  /** What a card calls its variable, and the one it links to. */
  const shownNames = (t: TokenEntry) => ({
    displayName: pathOf(t),
    ...(t.refs[0] ? { displayRef: paths.get(t.refs[0]) ?? t.refs[0].replace(/^--/, '') } : {}),
  });
  /** What a card, or a member of a set, stands for: the variable's CSS name, and the mode it is drawn in. */
  const cards = new Map<string, { name: string; theme?: string }>();
  const memberOf = new Map<string, { name: string; theme?: string }>();   // `${setId}\u0000${memberName}`

  /** A card's value, or its name, edited in place. A change that changes nothing is not an edit. */
  const fieldEditor = (t: TokenEntry, card: { name: string; theme?: string }) =>
    (field: 'name' | 'value', text: string) => {
      if (!onEdit) { return; }
      if (field === 'name') {
        // The text is the whole path, which the card showed; only a change to it is a rename.
        if (text.replace(/^--/, '') !== pathOf(t)) { onEdit({ kind: 'rename', name: card.name, newName: text }); }
      } else if (text !== t.rawValue) {
        onEdit({ kind: 'value', name: card.name, ...(card.theme ? { theme: card.theme } : {}), value: text });
      }
    };
  const editable = (t: TokenEntry) => !!onEdit && t.editable !== false;

  for (const t of tokens) {
    const baseY = y.get(t.name) ?? 0;
    const hasVariants = (t.variants?.length ?? 0) > 0;
    const card = { name: t.name, theme: t.theme };
    cards.set(t.name, card);
    nodes.push({
      id: t.name, type: 'tokenNode',
      position: { x: x(t.level), y: baseY },
      ...CARD_SIZE,
      ...ghostStyle(inChain(t)),
      draggable: false,
      data: {
        ...asCard(t),
        ...shownNames(t),
        sampleColor: resolveColor(t.name, tokenMap),
        cardWidth: CARD_WIDTH_DEFAULT,
        editingLocked: !editable(t),
        onFieldChange: fieldEditor(t, card),
        ...glyphOf(t),
        ...(chipsOf(t, hasVariants) ? { variantChips: chipsOf(t, hasVariants) } : {}),
      },
    });
    (t.variants ?? []).forEach((v, i) => {
      const id = variantCardId(t.name, v.variantKey!);
      const variantCard = { name: t.name, theme: v.theme };
      cards.set(id, variantCard);
      nodes.push({
        id, type: 'tokenNode',
        position: { x: x(t.level), y: baseY + (i + 1) * ROW_HEIGHT },
        ...CARD_SIZE,
        ...ghostStyle(inChain(t)),
        draggable: false,
        data: {
          ...asCard(v),
          ...shownNames(v),
          sampleColor: resolveEntryColor(v, tokenMap),
          cardWidth: CARD_WIDTH_DEFAULT,
          editingLocked: !editable(v),
          onFieldChange: fieldEditor(v, variantCard),
          ...glyphOf(v),
          isVariant: true,
          variantOf: t.name,
          variantIndex: i,
          variantChips: chipsOf(v, true),
        },
      });
    });
  }

  for (const c of collections) {
    for (const t of c.tokens) { memberOf.set(`${c.id}\u0000${t.name}`, { name: t.name, theme: c.theme }); }
    nodes.push({
      id: c.id, type: 'collectionNode',
      position: { x: x(c.level), y: y.get(c.id) ?? 0 },
      ...expectedSize(slotHeight(c.id, collectionMap, new Set(opts.expanded), tokenMap) - COLL_GAP),
      ...ghostStyle(setInChain(c)),
      draggable: false,
      data: {
        ...c,
        expanded: opts.expanded.has(c.id),
        resolvedColors: c.tokens.map(t => resolveEntryColor(t, tokenMap)),
        displayLabel: commonPath(c.tokens.map(pathOf)),
        displayMembers: c.tokens.map(t => ({ name: pathOf(t), value: valueShown(t, paths) })),
        onToggle: opts.onToggle,
        cardWidth: CARD_WIDTH_DEFAULT,
        // A member of an open set is edited like any card, in the mode that set's card is drawn in.
        onFieldChange: (name: string, field: 'name' | 'value', text: string) => {
          const member = c.tokens.find(t => t.name === name);
          if (member && editable(member)) { fieldEditor(member, { name, theme: c.theme })(field, text); }
        },
      },
    });
  }

  // ── Headers and buttons ───────────────────────────────────────────────────
  // Where a column's cards end: its slots stacked, the last with its gap.
  const slotOf = (id: string) => slotHeight(id, collectionMap, new Set(opts.expanded), tokenMap);
  const columnEnd = (level: number) => (orders.get(level) ?? []).reduce((end, id) => end + slotOf(id), 0);
  const nonEmpty = (level: number) => (orders.get(level) ?? []).length > 0;
  const theme = opts.theme ?? 'light';
  let tallest = 0;
  for (let level = 0; level < names.length; level++) {
    tallest = Math.max(tallest, columnEnd(level));
    const name = names[level];
    const strip = folded.has(name);
    // A search or a category leaves only the columns it finds something in, and no way to add to them. A strip stays.
    if (filtered && !nonEmpty(level) && !strip) { continue; }
    nodes.push({
      id: `column-header:${name}`, type: 'columnHeaderNode',
      position: { x: x(level), y: COL_LABEL_Y },
      ...(strip ? { ...expectedSize(COLLAPSED_HEADER_H), initialWidth: COLUMN_COLLAPSED_W, measured: { width: COLUMN_COLLAPSED_W, height: COLLAPSED_HEADER_H } } : expectedSize(HEADER_H)),
      draggable: false, selectable: false, focusable: false, style: TAKES_CLICKS,
      data: {
        label: name, sortMode: sorts[name] ?? 'explicit', theme, width: strip ? COLUMN_COLLAPSED_W : CARD_WIDTH_DEFAULT,
        onSortModeChange: (mode: SortMode) => opts.onSort?.(name, mode),
        ...(opts.onToggleColumn ? { collapsed: strip, onToggleCollapse: () => opts.onToggleColumn?.(name) } : {}),
      } satisfies ColumnHeaderData,
    });
    // A strip has no cards, so nothing to add to.
    if (strip || filtered || !opts.onNewToken) { continue; }
    const add = (where: 'top' | 'bottom', y: number) => nodes.push({
      id: `new-token:${where}:${name}`, type: 'newTokenNode',
      position: { x: x(level), y },
      ...expectedSize(NEW_TOKEN_H),
      draggable: false, selectable: false, focusable: false, style: TAKES_CLICKS,
      data: {
        label: pluginCopy.createToken, title: pluginCopy.createTokenIn(name, where), width: CARD_WIDTH_DEFAULT,
        onClick: (e: { clientX: number; clientY: number }) => opts.onNewToken?.(name, { x: e.clientX, y: e.clientY }),
      } satisfies AddData,
    });
    add('top', NEW_TOKEN_TOP_Y);
    // An empty column has the one button; another below it would only repeat it.
    if (nonEmpty(level)) { add('bottom', columnEnd(level)); }
  }
  if (!filtered && opts.onNewCollection) {
    // As tall as the tallest column, so it reads as the next column rather than as a button.
    const height = Math.max(NEW_COLLECTION_MIN_H, tallest + NEW_TOKEN_H + COLL_GAP - COL_LABEL_Y);
    nodes.push({
      id: 'new-collection', type: 'newCollectionNode',
      position: { x: x(names.length), y: COL_LABEL_Y },
      ...expectedSize(height),
      draggable: false, selectable: false, focusable: false, style: TAKES_CLICKS,
      data: {
        label: pluginCopy.createCollection, title: pluginCopy.createCollection, width: CARD_WIDTH_DEFAULT, height,
        onClick: opts.onNewCollection,
      } satisfies AddData,
    });
  }

  // ── Lines ─────────────────────────────────────────────────────────────────
  // A name belongs to the base card of its set; a themed card is only a fallback, as in the VS Code app.
  const toCard = new Map<string, string>();
  for (const c of collections) { if (!c.theme) { for (const t of c.tokens) { toCard.set(t.name, c.id); } } }
  for (const c of collections) { if (c.theme) { for (const t of c.tokens) { if (!toCard.has(t.name)) { toCard.set(t.name, c.id); } } } }
  // Cutting a line takes the link off the card it ends at.
  const cut = (edgeId: string) => {
    const edge = edges.find(e => e.id === edgeId);
    const end = edge && endOf(edge.target, edge.targetHandle);
    if (end) { onEdit?.({ kind: 'unlink', name: end.name, ...(end.theme ? { theme: end.theme } : {}) }); }
  };
  const edges: Edge[] = buildEdges(tokens, collections, toCard, cut, undefined, [], new Set(opts.expanded));

  /** The variable at one end of a line: a card, or a member of a set (whose connector is named for it). */
  function endOf(nodeId: string, handle: string | null | undefined) {
    return cards.get(nodeId) ?? (handle ? memberOf.get(`${nodeId}\u0000${handle}`) : undefined);
  }

  const link: Canvas['link'] = ({ source, target, sourceHandle, targetHandle }) => {
    const from = endOf(source, sourceHandle);
    const to = endOf(target, targetHandle);
    if (!from || !to || from.name === to.name) { return undefined; }
    return { kind: 'value', name: to.name, ...(to.theme ? { theme: to.theme } : {}), value: `var(${from.name})` };
  };

  // Who links to a name, found from the values themselves, so it holds for every mode and every card.
  const linkers = new Map<string, Set<string>>();
  for (const t of [...graph.tokens, ...collections.flatMap(c => c.tokens)]) {
    for (const ref of t.refs) { (linkers.get(ref) ?? linkers.set(ref, new Set()).get(ref)!).add(t.name); }
  }
  const dependents: Canvas['dependents'] = name => [...(linkers.get(name) ?? [])].filter(n => n !== name).sort();

  const categoryByName = new Map(graph.tokens.map(t => [t.name, figmaCategoryOfToken(t)]));

  const shownPath = (name: string) => paths.get(name) ?? name.replace(/^--/, '');
  let panelVariables: PanelVariable[] | undefined;
  const variables = () => (panelVariables ??= [...tokenMap.values()].map(t => {
    const sampleColor = resolveColor(t.name, tokenMap);
    return {
      name: t.name, refs: t.refs, rawValue: t.rawValue, file: t.file, level: t.level,
      displayName: shownPath(t.name), ...(sampleColor ? { sampleColor } : {}),
    };
  }));

  return { nodes, edges, link, dependents, pathOf: shownPath, categoryOf: name => categoryByName.get(name), variables };
}
