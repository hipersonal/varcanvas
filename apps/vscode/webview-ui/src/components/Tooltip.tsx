// Tooltip — the canonical pointing tooltip. Wrap anything that needs explaining:
//
//   <Tooltip content="Locks the isolation" placement="right"><button>…</button></Tooltip>
//
// For the common case, a circle-question-mark that explains the control beside it,
// use HelpTip. Reference: MUI's Tooltip (placement, enter delay, hoverable content,
// Escape to dismiss, flip when there is no room). Built here because the webview has
// no UI library: a wrapper for hover and focus, a portal so a transformed canvas
// node cannot clip or scale it, and a pure placement function.

import { cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { placeTooltip, type TooltipPlacement, type TooltipPosition } from '../utils/tooltipPosition';
import './Tooltip.css';

export type { TooltipPlacement };

export interface TooltipProps {
  /** What it says. Nothing (or an empty string) shows no tooltip at all. */
  content: ReactNode;
  /** The side it opens on; the opposite one when that has no room. */
  placement?: TooltipPlacement;
  /** How long the pointer rests before it opens (ms). Keyboard focus opens it at once. */
  enterDelay?: number;
  /** The pointer on the bubble's tail. */
  arrow?: boolean;
  /** Never opens, while the children stay as they are. */
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

/** How long it stays after the pointer leaves, so it can cross onto the bubble (ms). */
const LEAVE_DELAY = 100;

export function Tooltip({ content, placement = 'top', enterDelay = 300, arrow = true, disabled = false, className, children }: TooltipProps) {
  const id = useId();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<TooltipPosition | null>(null);

  const hasContent = content !== null && content !== undefined && content !== false && content !== '';
  const active = !disabled && hasContent;
  const visible = active && open;

  const clear = () => window.clearTimeout(timer.current);
  const openAfter = (ms: number) => { clear(); timer.current = window.setTimeout(() => setOpen(true), ms); };
  const closeAfter = (ms: number) => { clear(); timer.current = window.setTimeout(() => setOpen(false), ms); };
  useEffect(() => clear, []);

  // Measured once the bubble is in the DOM, hidden until then so it never flashes at 0,0.
  useLayoutEffect(() => {
    if (!visible) { setPos(null); return; }
    const anchor = anchorRef.current?.getBoundingClientRect();
    const tip = tipRef.current;
    if (!anchor || !tip) { return; }
    setPos(placeTooltip(
      { left: anchor.left, top: anchor.top, width: anchor.width, height: anchor.height },
      { width: tip.offsetWidth, height: tip.offsetHeight },
      placement, { width: window.innerWidth, height: window.innerHeight },
    ));
  }, [visible, content, placement]);

  // Escape closes it; scrolling or resizing moves what it points at, so it closes too.
  useEffect(() => {
    if (!visible) { return; }
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); } };
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [visible]);

  // In the themed root when there is one, so the --tooltip-* tokens resolve in dark too.
  const host = (visible && anchorRef.current?.closest('[data-theme]')) || document.body;
  const describedChild = visible && isValidElement(children)
    ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, { 'aria-describedby': id })
    : children;
  const side = pos?.placement ?? placement;

  return (
    <>
      <span
        ref={anchorRef}
        className={className ? `tooltip-anchor ${className}` : 'tooltip-anchor'}
        onMouseEnter={() => { if (active) { openAfter(enterDelay); } }}
        onMouseLeave={() => closeAfter(LEAVE_DELAY)}
        onFocus={() => { if (active) { openAfter(0); } }}
        onBlur={() => closeAfter(0)}
      >
        {describedChild}
      </span>
      {visible && createPortal(
        <div
          ref={tipRef}
          id={id}
          role="tooltip"
          className={`tooltip tooltip--${side}`}
          style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden', '--tooltip-arrow': `${pos?.arrow ?? 0}px` } as CSSProperties}
          onMouseEnter={clear}
          onMouseLeave={() => closeAfter(LEAVE_DELAY)}
        >
          {content}
          {arrow && <span className="tooltip__arrow" aria-hidden="true" />}
        </div>,
        host,
      )}
    </>
  );
}
