// Edges of the token graph, derived from `var()` references.
//
// Pure, so the routing rules are testable without mounting the canvas.

import type { Edge } from '@xyflow/react';
import type { CollectionEntry, TokenEntry } from '../types';
import type { EdgeData } from '../components/BezierConnectorEdge';
import { partTargetId } from '../components/CompositeNode';
import { compositeOf } from './composites';
import { contextsOf, declsOf, effectiveDecl, ownDecl, variantCardId, variantKeyOf } from './variantView';
import { attachToModeSets, mergeFoldedModeSetLines } from './modeSets';

const NO_IDS: ReadonlySet<string> = new Set();

/**
 * The stack, bottom to top (React Flow z-indexes):
 *   file group's panel  GROUP_Z        behind everything, so the lines cross it readably
 *   lines               EDGE_Z
 *   a selected line     EDGE_SELECTED_Z
 *   a hovered panel     GROUP_HOVER_Z  over every line while the pointer is in the group; back to GROUP_Z after
 *   cards               CARD_Z         a connector circle is inside its card and paints above it (graph.css)
 */
export const GROUP_Z = -1;
export const EDGE_Z = 0;
export const EDGE_SELECTED_Z = EDGE_Z + 1;
export const GROUP_HOVER_Z = EDGE_SELECTED_Z + 1;
export const CARD_Z = GROUP_HOVER_Z + 1;

/** A file group's panel: raised over the lines while it is hovered, behind them otherwise. */
export const groupZ = (hovered: boolean): number => (hovered ? GROUP_HOVER_Z : GROUP_Z);

/** The lines as drawn: a selected one above the rest. */
export function raiseSelected<E extends { selected?: boolean }>(edges: E[]): E[] {
  return edges.map(e => (e.selected ? { ...e, zIndex: EDGE_SELECTED_Z } : e));
}

/** Cards above every line. A node that already has a z (a file group's panel, below the lines) keeps it. */
export function aboveLines<N extends { zIndex?: number }>(nodes: N[]): N[] {
  return nodes.map(n => (n.zIndex === undefined ? { ...n, zIndex: CARD_Z } : n));
}

/** A converter that is drawn: the cards at its two ends, by card id. */
export interface DrawnConverter {
  id: string; sourceId?: string; targetId?: string;
  /** It writes what its own input reads: its lines are drawn in the danger colour. */
  loop?: boolean;
}

/**
 * A set generated from a seed token (VAR-33): a plain line from the token into
 * the set's input, with no node between. `seedHandle` is the member's handle
 * when the token is drawn inside a set's card.
 */
export interface DrawnGenerator {
  id: string; seedId: string; seedHandle?: string; targetId: string;
  /** Its seed takes its colour from what it generates: its line is drawn in the danger colour. */
  loop?: boolean;
}

/** Edge id of a generator's line. Token ids start with `--`, so these cannot clash with one. */
export const generatorEdgeId = (generatorId: string) => `gen:${generatorId}`;

/** Node id of a converter. Token ids start with `--`, so these cannot clash with one. */
export const converterNodeId = (converterId: string) => `conv:${converterId}`;

export function buildEdges(
  individualTokens: TokenEntry[],
  collections: CollectionEntry[],
  tokenToCollectionId: Map<string, string>,
  onDelete: (edgeId: string, source: string, target: string) => void,
  collapsedComposites: ReadonlySet<string> = NO_IDS,
  converters: readonly DrawnConverter[] = [],
  /**
   * Ids of the set cards that are open. When given, two sets that are both
   * collapsed are joined by one abridged line instead of one per member link;
   * left out, every member link is drawn as it is.
   */
  expandedSets?: ReadonlySet<string>,
  generators: readonly DrawnGenerator[] = [],
  /**
   * Cards folded away inside a collapsed file group (VAR-128), and the group each is in. A
   * line to or from one ends at the group's connector instead; expanding it restores the
   * lines to the cards.
   */
  foldedInto?: ReadonlyMap<string, string>,
  /** The theme `:root` is, so a base declaration and that theme's are told apart as one variant. */
  defaultTheme?: string,
): Edge<EdgeData>[] {
  // All valid node IDs in the current graph
  const validIds = new Set<string>([
    ...individualTokens.map(t => t.name),
    // The cards drawn beside a token for its other variants (its dark value beside its light one).
    ...individualTokens.flatMap(t => (t.variants ?? []).map(v => variantCardId(t.name, v.variantKey!))),
    ...collections.map(c => c.id),
  ]);
  const byName = new Map(individualTokens.map(t => [t.name, t]));

  const seen  = new Set<string>();
  const edges: Edge<EdgeData>[] = [];

  // `ownCard` pins the target to the card a member is drawn on. A set now has
  // one card per scope, and a name resolves to the BASE card — so a dark
  // card's member, resolved by name, would have its references drawn onto the
  // light card, and the dark card would show none of its own.
  const addEdge = (rawSource: string, rawTarget: string, partHandle?: string, ownCard?: string, inherited?: boolean) => {
    // Resolve to collection ID if the endpoint belongs to a collection
    const source = tokenToCollectionId.get(rawSource) ?? rawSource;
    const target = ownCard ?? tokenToCollectionId.get(rawTarget) ?? rawTarget;
    if (!validIds.has(source) || !validIds.has(target)) { return; }
    if (source === target) { return; } // no self-loops within a collection

    // When an endpoint is a collection member, wire to the specific per-member Handle.
    // Otherwise it's a plain VarCanvasNode, whose single handles carry the fixed
    // ids 'source'/'target' (see VarCanvasNode.tsx) — must match exactly, or
    // React Flow can't resolve the handle and the edge silently fails to render.
    const sourceHandle = tokenToCollectionId.has(rawSource) ? rawSource : 'source';
    const targetHandle = partHandle ?? (ownCard || tokenToCollectionId.has(rawTarget) ? rawTarget : 'target');

    // Include handle IDs in the edge key so multiple shade→target edges don't deduplicate
    const id = `${target}→${source}${sourceHandle ? `[${sourceHandle}]` : ''}${targetHandle ? `{${targetHandle}}` : ''}`;
    if (seen.has(id)) { return; }
    seen.add(id);
    edges.push({
      id, source, target, sourceHandle, targetHandle, animated: false, type: 'bezierConnector',
      data: inherited ? { onDelete, inherited } : { onDelete },
    });
  };

  // Every declaration a token makes, counting the ones its variant cards stand for.
  const allDecls = (t: TokenEntry) => [...declsOf(t), ...(t.variants ?? []).map(ownDecl)];

  // The cards drawn for a token, by the variant each stands for: its own, and its variants'.
  const cardsOf = (t: TokenEntry): Map<string, string> => {
    const cards = new Map([[variantKeyOf(t, defaultTheme), t.name]]);
    for (const v of t.variants ?? []) { cards.set(v.variantKey!, variantCardId(t.name, v.variantKey!)); }
    return cards;
  };

  /**
   * The lines into one of a token's cards. In every variant where the declaration
   * the card stands for is in effect, the card reads the source's value there: a
   * `:root` token reading `--surface` reads its light value in Light and its dark
   * value in Dark, so both are drawn. With more than one, the line from the card's
   * own variant is solid and the rest are dotted: values it takes on because it
   * declares nothing of its own there. A card fed from one card only has it solid.
   */
  const linkVariants = (t: TokenEntry, card: string, key: string, refs: readonly string[]) => {
    const decls = allDecls(t);
    const own = decls.find(d => variantKeyOf(d, defaultTheme) === key);
    for (const ref of refs) {
      const src = byName.get(ref);
      if (!src || !own) { addEdge(ref, card); continue; }
      const srcDecls = allDecls(src);
      const srcCards = cardsOf(src);
      const from = new Map<string, boolean>(); // source card → seen from the card's own variant
      for (const ctx of contextsOf([...decls, ...srcDecls], defaultTheme)) {
        const mine = effectiveDecl(decls, ctx);
        if (!mine || variantKeyOf(mine, defaultTheme) !== key) { continue; }
        const theirs = effectiveDecl(srcDecls, ctx);
        const srcCard = theirs && srcCards.get(variantKeyOf(theirs, defaultTheme));
        if (srcCard) { from.set(srcCard, (from.get(srcCard) ?? false) || ctx.key === key); }
      }
      // None drawn (the filter leaves the source's matching values out): the plain card, as before.
      if (from.size === 0) { addEdge(ref, card); continue; }
      for (const [srcCard, direct] of from) { addEdge(srcCard, card, undefined, undefined, from.size > 1 && !direct); }
    }
  };

  for (const t of individualTokens) {
    // An expanded composite takes each reference on the parameter it feeds;
    // collapsed, its rows (and their handles) are gone, so edges land on the card.
    const model = compositeOf(t);
    if (model && !collapsedComposites.has(t.name)) {
      for (const { ref, role } of model.refEdges) { addEdge(ref, t.name, partTargetId(role)); }
      continue;
    }
    linkVariants(t, t.name, variantKeyOf(t, defaultTheme), t.refs);
    // A variant's card takes the references that variant makes, from the same variant of the
    // token it names when that has one, and from the plain card where it has none.
    for (const v of t.variants ?? []) {
      linkVariants(t, variantCardId(t.name, v.variantKey!), v.variantKey!, v.refs);
    }
  }
  for (const c of collections) {
    for (const member of c.tokens) {
      // Target the member itself so addEdge resolves targetHandle to the
      // member's own entry connector (per-member target Handles on the node).
      for (const ref of member.refs) { addEdge(ref, member.name, undefined, c.id); }
    }
  }

  // A token grouped as a set is one card: the lines its variants' cards would have end at its rows.
  edges.splice(0, edges.length, ...attachToModeSets(edges, individualTokens));
  if (expandedSets) { edges.splice(0, edges.length, ...mergeFoldedModeSetLines(edges, individualTokens, expandedSets)); }

  if (expandedSets) { abridgeCollapsedSets(edges, collections, expandedSets, onDelete); }

  // VAR-166: a converter is drawn between its two sets. The direct per-member
  // links from the input set to the output set are still true, but the node
  // now says what they amount to, so they recede rather than vanish.
  for (const conv of converters) {
    // An end with no set attached has no line. One that names a set that is not
    // on the canvas is a converter that cannot be drawn.
    if ((conv.sourceId && !validIds.has(conv.sourceId)) || (conv.targetId && !validIds.has(conv.targetId))) { continue; }
    const input  = conv.sourceId;
    const output = conv.targetId;
    const node = converterNodeId(conv.id);
    if (input && output) {
      for (const e of edges) {
        if (e.source === input && e.target === output) { e.data = { ...e.data!, faded: true }; }
      }
    }
    const data: EdgeData = { onDelete, converterId: conv.id, ...(conv.loop ? { loop: true } : {}) };
    if (input)  { edges.push({ id: `${node}[in]`,  source: input, sourceHandle: 'source', target: node,   targetHandle: 'target', animated: false, type: 'bezierConnector', data }); }
    if (output) { edges.push({ id: `${node}[out]`, source: node,  sourceHandle: 'source', target: output, targetHandle: 'target', animated: false, type: 'bezierConnector', data }); }
  }

  // A generated set is joined to its seed by one line. The seed's own links
  // into the set, if it had any, are still true, so they recede as a converter's do.
  for (const g of generators) {
    if (!validIds.has(g.seedId) || !validIds.has(g.targetId) || g.seedId === g.targetId) { continue; }
    for (const e of edges) {
      if (e.source === g.seedId && e.target === g.targetId) { e.data = { ...e.data!, faded: true }; }
    }
    edges.push({
      id: generatorEdgeId(g.id), source: g.seedId, sourceHandle: g.seedHandle ?? 'source',
      target: g.targetId, targetHandle: 'target', animated: false, type: 'bezierConnector',
      data: { onDelete, converterId: g.id, ...(g.loop ? { loop: true } : {}) },
    });
  }

  const drawn = foldedInto && foldedInto.size > 0 ? attachToFoldedGroups(edges, foldedInto) : edges;
  return drawn.map(e => ({ ...e, zIndex: EDGE_Z }));
}

/**
 * Move the ends of lines that touch a card folded into a group onto that group. The group
 * has a connector for every card it hides, all at one spot, so lines that would be drawn
 * on top of each other are drawn once, with the number they stand for. There is nothing in
 * such a line to sever: unfold the group to reach the links themselves.
 */
function attachToFoldedGroups(edges: Edge<EdgeData>[], foldedInto: ReadonlyMap<string, string>): Edge<EdgeData>[] {
  const out = new Map<string, Edge<EdgeData>>();
  for (const e of edges) {
    const fromGroup = foldedInto.get(e.source);
    const toGroup   = foldedInto.get(e.target);
    if (!fromGroup && !toGroup) { out.set(e.id, e); continue; }
    if (fromGroup && fromGroup === toGroup) { continue; }     // both ends inside one group: nothing to draw

    // A set's own connector is `source` / `target`; on a group it is the card's id.
    const handle = (node: string, id: string | null | undefined, group: string | undefined) =>
      (group ? (id === 'source' || id === 'target' || !id ? node : id) : id ?? undefined);
    const sourceHandle = handle(e.source, e.sourceHandle, fromGroup);
    const targetHandle = handle(e.target, e.targetHandle, toGroup);
    const source = fromGroup ?? e.source;
    const target = toGroup ?? e.target;
    // Everything on a group sits in one place, so its handle does not tell two lines apart.
    const key = `${source}|${fromGroup ? '*' : sourceHandle}|${target}|${toGroup ? '*' : targetHandle}`;
    const id = `${key}[folded]`;
    const seen = out.get(id);
    if (seen) { seen.data = { ...seen.data!, links: (seen.data?.links ?? 1) + 1 }; continue; }
    out.set(id, {
      ...e, id, source, target, sourceHandle, targetHandle, deletable: false, reconnectable: false,
      data: { ...e.data!, abridged: true, links: 1 },
    });
  }
  return [...out.values()];
}

/**
 * Between two collapsed sets the member links have nowhere to land but the two
 * diamonds, so they are summed up as one line from diamond to diamond. It is a
 * picture of the member links and not a link of its own: it carries no sever
 * button and cannot be moved, and the members are still what holds the
 * references. Open either set and the member lines come back.
 */
function abridgeCollapsedSets(
  edges: Edge<EdgeData>[],
  collections: CollectionEntry[],
  expandedSets: ReadonlySet<string>,
  onDelete: EdgeData['onDelete'],
) {
  const collapsed = new Set(collections.filter(c => !expandedSets.has(c.id)).map(c => c.id));
  const counts = new Map<string, { source: string; target: string; links: number }>();
  for (let i = edges.length - 1; i >= 0; i--) {
    const { source, target } = edges[i];
    if (!collapsed.has(source) || !collapsed.has(target)) { continue; }
    const key = `${target}→${source}`;
    const entry = counts.get(key) ?? { source, target, links: 0 };
    entry.links++;
    counts.set(key, entry);
    edges.splice(i, 1);
  }
  for (const [key, { source, target, links }] of [...counts].reverse()) {
    edges.push({
      id: `${key}[set]`, source, target, sourceHandle: 'source', targetHandle: 'target',
      animated: false, type: 'bezierConnector', deletable: false, reconnectable: false,
      data: { onDelete, abridged: true, links },
    });
  }
}
