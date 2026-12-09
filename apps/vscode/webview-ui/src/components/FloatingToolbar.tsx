/* FloatingToolbar — Figma ta-header-filter-toolbar (node 568:9821)
   A pill floated over its container: drag handle, the token-chain toggles, a
   separator, and the column / free-form layout switch.

   It starts centred at the bottom and can be dragged by the grip anywhere inside its
   container, staying at least `gap` px from every edge. Render it inside a
   positioned container (React Flow's wrapper in the app). The grip also moves with
   the arrow keys (Shift for bigger steps).

   Each filter toggle is an icon-only secondary Button: Default when off, Pressed
   when on. "Hide ghosts" refines "Highlight Token Chain", so it is disabled — and
   reads as off — while the chain highlight is off. (The hide-tokens-not-on-selected-
   files toggle lives in the sidebar's FILES header, next to the files it filters.)
   The third toggle draws the @import chains between file groups (VAR-172); with no
   import between the files on the canvas it has nothing to show, so it is disabled. */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Ghost, Lock, PinOff, Workflow } from 'lucide-react';
import { Button } from './Button';
import { LayoutSwitch, type LayoutMode } from './LayoutSwitch';
import { GripIcon, ImportChainIcon } from './ToolbarIcons';
import { importChainCopy } from '../utils/importChainCopy';
import { clearPinsCopy } from '../utils/pinCopy';
import { clampToBounds, type Point } from '../utils/dragBounds';
import './FloatingToolbar.css';

interface Props {
  id?: string;
  /** Minimum distance, in px, between the toolbar and every edge of its container. */
  gap?: number;
  /** Highlight the selected token's chain; everything else turns into a ghost. */
  highlightDeps?: boolean;
  onHighlightDepsChange?: (v: boolean) => void;
  /** The isolation is locked (alt-i): the chain button shows a lock in place of its icon. */
  isolationLocked?: boolean;
  /** Remove the ghosts from view instead of dimming them. Only meaningful while `highlightDeps` is on. */
  hideGhosts?: boolean;
  onHideGhostsChange?: (v: boolean) => void;
  /** Draw the @import chains between file groups (VAR-172). The button, and the separator after it, are left out when there is no handler (a Figma file has no imports). */
  importChains?: boolean;
  onImportChainsChange?: (v: boolean) => void;
  /** There is at least one @import between files grouped on the canvas; without one the toggle is disabled. */
  importChainsAvailable?: boolean;
  /** Takes the pin off every card. The button is left out when there is no handler (the Figma plugin has no pins), and disabled while `pinCount` is 0. */
  onClearPins?: () => void;
  pinCount?: number;
  /** Canvas layout. The switch is disabled until free-form layout exists. */
  layoutMode?: LayoutMode;
  onLayoutModeChange?: (mode: LayoutMode) => void;
  layoutSwitchDisabled?: boolean;
}

/**
 * Distance, in px, from the edge of the pane — the toolbar's at rest, and
 * whatever else sits against that edge (the column headers). Mirrors
 * `--space2-16`; a number because it feeds layout arithmetic, not just CSS.
 */
export const EDGE_GAP = 16;

const KEY_STEP       = 8;
const KEY_STEP_LARGE = 32;

export function FloatingToolbar({
  id = 'ta-header-filter-toolbar',
  gap = EDGE_GAP,
  highlightDeps = false, onHighlightDepsChange, isolationLocked = false,
  hideGhosts = false, onHideGhostsChange,
  importChains = false, onImportChainsChange, importChainsAvailable = false,
  onClearPins, pinCount = 0,
  layoutMode = 'column', onLayoutModeChange, layoutSwitchDisabled = true,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const barRef  = useRef<HTMLDivElement>(null);
  const drag    = useRef<{ startX: number; startY: number; origin: Point } | null>(null);

  // null = default position (centred at the bottom); set once the user moves the bar.
  const [pos, setPos]           = useState<Point | null>(null);
  const [dragging, setDragging] = useState(false);

  const sizes = () => {
    const host = hostRef.current!;
    const bar  = barRef.current!;
    return {
      box:       { width: bar.offsetWidth,   height: bar.offsetHeight },
      container: { width: host.clientWidth,  height: host.clientHeight },
    };
  };

  /** Where the bar is right now, relative to its container. */
  const currentPos = (): Point => {
    const bar  = barRef.current!.getBoundingClientRect();
    const host = hostRef.current!.getBoundingClientRect();
    return { x: bar.left - host.left, y: bar.top - host.top };
  };

  const moveTo = (p: Point) => {
    const { box, container } = sizes();
    setPos(clampToBounds(p, box, container, gap));
  };

  // Keep a moved bar inside the container when the container changes size.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') { return; }
    const observer = new ResizeObserver(() => {
      setPos(p => {
        if (!p || !barRef.current) { return p; }
        const { box, container } = sizes();
        const next = clampToBounds(p, box, container, gap);
        return next.x === p.x && next.y === p.y ? p : next;
      });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [gap]);

  const onGripPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) { return; }
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { startX: e.clientX, startY: e.clientY, origin: currentPos() };
    setDragging(true);
  };

  const onGripPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) { return; }
    moveTo({ x: d.origin.x + e.clientX - d.startX, y: d.origin.y + e.clientY - d.startY });
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) { return; }
    drag.current = null;
    setDragging(false);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const onGripKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    const d = delta[e.key];
    if (!d) { return; }
    e.preventDefault();
    e.stopPropagation();
    const p = pos ?? currentPos();
    moveTo({ x: p.x + d[0], y: p.y + d[1] });
  };

  const position: CSSProperties = pos
    ? { left: pos.x, top: pos.y }
    : { left: '50%', bottom: gap, transform: 'translateX(-50%)' };

  return (
    <div ref={hostRef} className="floating-toolbar-host">
      <div
        ref={barRef}
        id={id}
        className={`floating-toolbar${dragging ? ' floating-toolbar--dragging' : ''}`}
        style={position}
        role="toolbar"
        aria-label="Canvas filters"
      >
        <div
          className="floating-toolbar__grip"
          role="button"
          tabIndex={0}
          aria-label="Move toolbar"
          title="Drag to move (or use the arrow keys)"
          onPointerDown={onGripPointerDown}
          onPointerMove={onGripPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onGripKeyDown}
        >
          <GripIcon />
        </div>
        <Button
          id="ta-filter-highlight-dep"
          ariaLabel="Highlight Token Chain"
          title={isolationLocked ? 'Highlight Token Chain (locked, press alt-i to release)' : 'Highlight Token Chain'}
          pressed={highlightDeps}
          onClick={() => onHighlightDepsChange?.(!highlightDeps)}
          leadingIcon={isolationLocked ? <Lock /> : <Workflow />}
        />
        <Button
          id="ta-filter-hideghosts"
          ariaLabel="Hide ghosts"
          title={highlightDeps ? 'Hide ghosts' : 'Hide ghosts (turn on Highlight Token Chain first)'}
          disabled={!highlightDeps}
          pressed={highlightDeps && hideGhosts}
          onClick={() => onHideGhostsChange?.(!hideGhosts)}
          leadingIcon={<Ghost />}
        />
        {onClearPins && (
          <Button
            id="ta-filter-clear-pins"
            ariaLabel={clearPinsCopy.label}
            title={pinCount > 0 ? clearPinsCopy.label : clearPinsCopy.nonePinned}
            disabled={pinCount === 0}
            onClick={onClearPins}
            leadingIcon={<PinOff />}
          />
        )}
        <span className="floating-toolbar__separator" role="separator" aria-orientation="vertical" />
        {onImportChainsChange && (<>
        <Button
          id="ta-filter-import-chains"
          ariaLabel={importChainCopy.toggle}
          title={importChainsAvailable ? importChainCopy.toggle : importChainCopy.unavailable}
          disabled={!importChainsAvailable}
          pressed={importChainsAvailable && importChains}
          onClick={() => onImportChainsChange?.(!importChains)}
          leadingIcon={<ImportChainIcon />}
        />
        <span className="floating-toolbar__separator" role="separator" aria-orientation="vertical" />
        </>)}
        <LayoutSwitch
          id="ta-switch-column-free"
          value={layoutMode}
          onChange={onLayoutModeChange}
          disabled={layoutSwitchDisabled}
          title={layoutSwitchDisabled ? 'Column / free-form layout (not available yet)' : 'Column / free-form layout'}
        />
      </div>
    </div>
  );
}
