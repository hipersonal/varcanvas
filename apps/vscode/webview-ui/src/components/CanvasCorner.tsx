// CanvasCorner — the bottom-right of the pane: the zoom controls in a row above
// the minimap. They share one state, so the corner is either shown or hidden as
// a whole.
//
// Pinned (the default), it stays. Unpinned, it is invisible at rest, appears
// whenever the canvas moves (pan, zoom, fit) and fades HIDE_AFTER_MS after the
// last movement; the pointer over it holds it open. The pin lives on the minimap.
//
// Must render inside <ReactFlow>. The zoom controls are passed in, so this does
// not need to know what is on them.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useOnViewportChange } from '@xyflow/react';
import { Minimap } from './Minimap';
import './CanvasCorner.css';

export const HIDE_AFTER_MS = 3000;

export function CanvasCorner({ children }: { children: ReactNode }) {
  const [moving, setMoving] = useState(false);
  const [pinned, setPinned] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = useCallback(() => { clearTimeout(hideTimer.current); setMoving(true); }, []);
  const hideLater = useCallback(() => {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setMoving(false), HIDE_AFTER_MS);
  }, []);

  // Every movement restarts the countdown, so it runs from the *last* one.
  useOnViewportChange({ onStart: show, onChange: show, onEnd: hideLater });
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const visible = moving || pinned;

  return (
    <div
      className={`canvas-corner${visible ? ' is-visible' : ''}`}
      onMouseEnter={show}
      onMouseLeave={hideLater}
    >
      {children}
      <Minimap visible={visible} pinned={pinned} onTogglePin={() => setPinned(p => !p)} />
    </div>
  );
}
