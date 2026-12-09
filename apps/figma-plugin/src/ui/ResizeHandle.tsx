import { useRef } from 'react';
import { clampWindowSize, type WindowSize } from '../shared/protocol';
import { pluginCopy } from './copy';

// A Figma plugin window has no resize handle of its own, so the UI draws one in
// the bottom-right corner and asks the main thread, which alone can resize it, for
// the new size (see `WINDOW_LIMITS`, which both sides keep to).

const KEY_STEP = 20;
const KEY_STEP_BIG = 100;

/** The size after the pointer has moved by (dx, dy) from where a drag began. Pure, so it can be tested. */
export function sizeAfterDrag(start: WindowSize, dx: number, dy: number): WindowSize {
  return clampWindowSize(start.width + dx, start.height + dy);
}

export function ResizeHandle({ onResize }: { onResize: (width: number, height: number) => void }) {
  // Pointer positions are read on the SCREEN, not in the window: the window moves under
  // the pointer as it resizes, which would make a window-relative position drift.
  const drag = useRef<{ size: WindowSize; x: number; y: number } | null>(null);
  const last = useRef<WindowSize | null>(null);

  const send = (size: WindowSize) => {
    if (last.current && last.current.width === size.width && last.current.height === size.height) { return; }
    last.current = size;
    onResize(size.width, size.height);
  };
  const current = (): WindowSize => ({ width: window.innerWidth, height: window.innerHeight });

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={pluginCopy.resizeWindow}
      title={pluginCopy.resizeWindow}
      tabIndex={0}
      onPointerDown={e => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { size: current(), x: e.screenX, y: e.screenY };
        last.current = null;
      }}
      onPointerMove={e => {
        if (drag.current) { send(sizeAfterDrag(drag.current.size, e.screenX - drag.current.x, e.screenY - drag.current.y)); }
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      // The window takes a moment to follow a request, so keys build on the size last asked for.
      onBlur={() => { last.current = null; }}
      onKeyDown={e => {
        const step = e.shiftKey ? KEY_STEP_BIG : KEY_STEP;
        const by: Record<string, [number, number]> = {
          ArrowRight: [step, 0], ArrowLeft: [-step, 0], ArrowDown: [0, step], ArrowUp: [0, -step],
        };
        const delta = by[e.key];
        if (!delta) { return; }
        e.preventDefault();
        send(sizeAfterDrag(last.current ?? current(), delta[0], delta[1]));
      }}
      style={{
        position: 'fixed', right: 0, bottom: 0, zIndex: 20,
        width: 'var(--space2-32)', height: 'var(--statusbar-height)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end',
        cursor: 'nwse-resize', touchAction: 'none', userSelect: 'none',
        color: 'var(--statusbar-text-muted)',
      }}
    >
      {/* Two diagonal strokes, the usual grip. */}
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style={{ margin: '0 var(--space2-4) var(--space2-4) 0' }}>
        <path d="M11 3 L3 11 M11 7 L7 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      </svg>
    </div>
  );
}
