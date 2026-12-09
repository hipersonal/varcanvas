import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Controls, getViewportForBounds, ReactFlow, useNodesState, useReactFlow, useStore, type Connection, type Edge, type Node, type Rect } from '@xyflow/react';
import { BezierConnectorEdge } from '@varcanvas/ui/components/BezierConnectorEdge';
import { CanvasCorner } from '@varcanvas/ui/components/CanvasCorner';
import { ClampZoom } from '@varcanvas/ui/components/ClampZoom';
import { CollectionNode } from '@varcanvas/ui/components/CollectionNode';
import { VarCanvasNode } from '@varcanvas/ui/components/VarCanvasNode';
import { ZoomResetButton } from '@varcanvas/ui/components/ZoomResetButton';
import type { CategoryId } from '@varcanvas/ui/utils/categories';
import { connectorHierarchy } from '@varcanvas/ui/utils/connectionRules';
import { isSpacePanKey, SPACE_PAN_CLASS } from '@varcanvas/ui/utils/spacePan';
import { isTypingTarget } from '@varcanvas/ui/utils/pinKey';
import { ColumnHeaderNode, NewCollectionNode, NewTokenNode } from './columnNodes';
import type { ChainFilter } from './chainGhosts';
import { buildSampleGraph } from './sampleGraph';

// The same registries the VS Code canvas uses (App.tsx), declared at module
// level so React Flow never sees them change.
const nodeTypes = {
  tokenNode: VarCanvasNode, collectionNode: CollectionNode,
  // The plugin's own (VAR-218): what a column is made of besides its cards.
  columnHeaderNode: ColumnHeaderNode, newTokenNode: NewTokenNode, newCollectionNode: NewCollectionNode,
};
const edgeTypes = { bezierConnector: BezierConnectorEdge };

/** How far the view may zoom in to frame what a filter leaves: to 100%, so one card is not blown up. */
export const FIT_MAX_ZOOM = 1;
/** The furthest the view may zoom out. */
const MIN_ZOOM = 0.2;
/** How much room is left around the framed cards, as a share of the view. */
const FIT_PADDING = 0.2;
/** Let the filtered cards take their places before the view is framed on them. */
const FIT_AFTER_MS = 120;
/** The gap the opening view leaves between the pane's top-left corner and the first column, as the mockups draw it. */
export const OPEN_MARGIN = 24;

/**
 * The view the canvas opens at: 100%, with the top-left of what it draws `OPEN_MARGIN` in from
 * the pane's corner. The columns stand in a row from the left, so that is the first column's
 * header (or the Create Collection column, when there is none).
 */
export function openingView(nodes: readonly Pick<Node, 'position' | 'parentId'>[]) {
  const top = nodes.filter(n => !n.parentId);
  if (top.length === 0) { return { x: OPEN_MARGIN, y: OPEN_MARGIN, zoom: 1 }; }
  const minX = Math.min(...top.map(n => n.position.x));
  const minY = Math.min(...top.map(n => n.position.y));
  return { x: OPEN_MARGIN - minX, y: OPEN_MARGIN - minY, zoom: 1 };
}

/**
 * Panning, as in the VS Code app: a left-drag on the canvas rubber-band-selects, and only the middle
 * button, or the left one while Space is held, pans. A plain drag used to pan, and a press that
 * moved even a little then never became a click, so a button on the canvas (Create Collection,
 * Create Token) could be missed. While Space is held the canvas is click-through (SPACE_PAN_CLASS),
 * so the press lands on the pane whatever the pointer is over.
 */
export function useSpaceHeld(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!isSpacePanKey(e)) { return; }
      e.preventDefault();     // not a page scroll, nor a press of the button that has focus
      setHeld(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'Space') { return; }
      if (!isTypingTarget(e.target)) { e.preventDefault(); }
      setHeld(false);
    };
    const blur = () => setHeld(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);
  return held;
}

/**
 * The nodes as they are now drawn, with what React Flow learned about the ones that were there before:
 * their measured size (while the size the card was expected to have is unchanged) and whether they are
 * selected. Without it the minimap would lose every size on each re-read of the file, which is every second or so.
 */
export function carryOver(next: Node[], prev: readonly Node[]): Node[] {
  const before = new Map(prev.map(n => [n.id, n]));
  return next.map(n => {
    const old = before.get(n.id);
    if (!old) { return n; }
    const sameSize = old.initialWidth === n.initialWidth && old.initialHeight === n.initialHeight;
    return {
      ...n,
      ...(old.measured && sameSize ? { measured: old.measured } : {}),
      ...(old.selected !== undefined ? { selected: old.selected } : {}),
    };
  });
}

export interface PluginCanvasProps {
  nodes?: Node[];
  edges?: Edge[];
  /** A line was drawn between two connectors. Left out, no line can be drawn. */
  onConnect?: (connection: Connection) => void;
  /** The pointer's secondary button on a card. */
  onNodeContextMenu?: (event: React.MouseEvent, node: Node) => void;
  /** The keyword search's terms, for the sample graph; a real graph is filtered where it is built. */
  search?: readonly string[];
  /** The categories picked, for the sample graph; a real graph is filtered where it is built. */
  categories?: ReadonlySet<CategoryId>;
  /** Highlight Token Chain, for the sample graph; a real graph is isolated where it is built. */
  chain?: ChainFilter;
  /**
   * Changes when the filter does (and only then). The view is then framed on what is left, zooming
   * in as well as out: a filter that leaves three cards in a corner of a wide canvas would
   * otherwise leave them small.
   */
  filterKey?: string;
  /** How far in the view may zoom, as React Flow takes it (1 is 100%). Left out, 100%. */
  maxZoom?: number;
  /** The ids of the cards selected, whenever the selection changes. */
  onSelectionChange?: (ids: string[]) => void;
  /** Drawn over the canvas, inside it: the floating toolbar. */
  toolbar?: ReactNode;
  /**
   * Pan to a variable's card, keeping the zoom: a step of the panel's link chain. `n` makes asking twice for the
   * same one a new request. A member of a set is shown by its set's card.
   */
  focus?: { name: string; n: number };
  /** The variable asked for has no card drawn: a filter, or a closed column, is hiding it. */
  onFocusMissed?: (name: string) => void;
}

/** The view that frames `bounds` in a pane of this size: as close as 100%, and no further out than the canvas allows. */
export const viewFor = (bounds: Rect, width: number, height: number) =>
  getViewportForBounds(bounds, width, height, MIN_ZOOM, FIT_MAX_ZOOM, FIT_PADDING);

/** Carries out a `focus` request. Must render inside <ReactFlow>. */
function FocusOn({ focus, onMissed }: { focus?: { name: string; n: number }; onMissed?: (name: string) => void }) {
  const rf = useReactFlow();
  const missed = useRef(onMissed);
  missed.current = onMissed;
  useEffect(() => {
    if (!focus) { return; }
    const shown = rf.getNodes().filter(n => !n.hidden);
    const node = shown.find(n => n.id === focus.name)
      ?? shown.find(n => n.type === 'collectionNode' && ((n.data as { tokens?: Array<{ name: string }> }).tokens ?? []).some(t => t.name === focus.name));
    if (!node) { missed.current?.(focus.name); return; }
    const width = node.measured?.width ?? node.initialWidth ?? 0;
    const height = node.measured?.height ?? node.initialHeight ?? 0;
    void rf.setCenter(node.position.x + width / 2, node.position.y + height / 2, { zoom: rf.getZoom(), duration: 400 });
    // A request is the `n` it carries; the rest is read when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);
  return null;
}

/**
 * Frames the cards that are left whenever the filter changes. Must render inside <ReactFlow>.
 * The view is worked out here and set directly: React Flow's own `fitView` waits in a queue for
 * every card to be measured, and the cards that are not on screen never are.
 */
function FitToShown({ filterKey, nodes }: { filterKey: string; nodes: Node[] }) {
  const rf = useReactFlow();
  const width = useStore(s => s.width);
  const height = useStore(s => s.height);
  // Read when the timer fires, so the effect runs for a change of filter and for nothing else.
  const latest = useRef({ rf, nodes, width, height });
  latest.current = { rf, nodes, width, height };
  const first = useRef(true);

  useEffect(() => {
    // The canvas opens at its opening view (`openingView`); only a change of filter is for this.
    if (first.current) { first.current = false; return; }
    const timer = window.setTimeout(() => {
      const { rf, nodes, width, height } = latest.current;
      // No filter left: back to where the canvas opened.
      if (filterKey === '') { void rf.setViewport(openingView(nodes), { duration: 400 }); return; }
      const ids = nodes.filter(n => !n.hidden).map(n => n.id);
      if (ids.length === 0) { return; }
      void rf.setViewport(viewFor(rf.getNodesBounds(ids), width, height), { duration: 400 });
    }, FIT_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [filterKey]);

  return null;
}

export function PluginCanvas({ nodes, edges, onConnect, onNodeContextMenu, search, categories, chain, filterKey = '', onSelectionChange, toolbar, maxZoom = FIT_MAX_ZOOM, focus, onFocusMissed }: PluginCanvasProps = {}) {
  const [expanded, setExpanded] = useState(false);
  const spaceHeld = useSpaceHeld();
  const sample = useMemo(
    () => buildSampleGraph({ expanded, onToggle: () => setExpanded(v => !v), search, categories, chain }),
    [expanded, search, categories, chain],
  );
  const shown = nodes ?? sample.nodes;
  // Kept in state so React Flow can say how big each card turned out to be (the minimap needs it).
  const [drawn, setDrawn, onNodesChange] = useNodesState<Node>(shown);
  useEffect(() => { setDrawn(prev => carryOver(shown, prev)); }, [shown, setDrawn]);

  // React Flow subscribes again whenever this changes, so it stays the same function.
  const onSelectionRef = useRef(onSelectionChange);
  onSelectionRef.current = onSelectionChange;
  const reportSelection = useCallback(({ nodes: picked }: { nodes: Node[] }) => onSelectionRef.current?.(picked.map(n => n.id)), []);

  // A line joins like to like: one variable's circle to another's. A set's diamond stands for the
  // whole set, and there is nothing in a file to link a whole set to.
  const isValidConnection = (c: Connection | Edge): boolean => {
    const ends = [
      { id: c.source, handle: c.sourceHandle },
      { id: c.target, handle: c.targetHandle },
    ];
    return ends.every(e => connectorHierarchy({ nodeType: shown.find(n => n.id === e.id)?.type, handleId: e.handle }) === 'single');
  };

  return (
    <ReactFlow
      nodes={drawn}
      onNodesChange={onNodesChange}
      edges={edges ?? sample.edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      defaultEdgeOptions={{ animated: false, type: 'bezierConnector' }}
      // Read once, when the canvas mounts: what it opens at, as the mockups place it.
      defaultViewport={openingView(shown)}
      // Middle-click always pans; left-click only while Space is held, otherwise it rubber-band-selects.
      panOnDrag={spaceHeld ? [0, 1] : [1]}
      selectionOnDrag={!spaceHeld}
      multiSelectionKeyCode={['Meta', 'Control']}
      className={spaceHeld ? SPACE_PAN_CLASS : undefined}
      nodesConnectable={!!onConnect}
      onConnect={onConnect}
      isValidConnection={isValidConnection}
      onNodeContextMenu={onNodeContextMenu}
      onSelectionChange={reportSelection}
      minZoom={MIN_ZOOM}
      maxZoom={maxZoom}
      // A big file has thousands of cards and only a few are on screen; the rest are not drawn at all.
      // Each card carries its expected size (graphToCanvas.ts) so what is in view is known before it is drawn.
      onlyRenderVisibleElements
    >
      {/* The zoom controls above the minimap: the same corner as the VS Code app's. */}
      <CanvasCorner>
        <Controls showInteractive={false} orientation="horizontal">
          <ZoomResetButton />
        </Controls>
      </CanvasCorner>
      {toolbar}
      <FitToShown filterKey={filterKey} nodes={shown} />
      <ClampZoom maxZoom={maxZoom} />
      <FocusOn focus={focus} onMissed={onFocusMissed} />
    </ReactFlow>
  );
}
