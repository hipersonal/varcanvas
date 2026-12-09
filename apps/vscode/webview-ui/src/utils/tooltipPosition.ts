// Where a tooltip goes relative to what it describes.
//
// Pure, so the flipping and clamping rules are testable without a layout engine.
// Coordinates are viewport pixels (the tooltip is `position: fixed`).

export type TooltipPlacement = 'top' | 'right' | 'bottom' | 'left';

export interface Box { left: number; top: number; width: number; height: number }
export interface Size { width: number; height: number }

export interface TooltipPosition {
  /** The side it ended up on: the one asked for, or the opposite when that had no room. */
  placement: TooltipPlacement;
  left: number;
  top: number;
  /** Where the arrow sits along the tooltip's edge, from its start (left or top), in px. */
  arrow: number;
}

export interface PlaceOptions {
  /** Space between the anchor and the tooltip, arrow included. */
  gap?: number;
  /** Closest the tooltip may come to the viewport edge. */
  margin?: number;
  /** Closest the arrow may come to a corner of the tooltip. */
  arrowInset?: number;
}

const OPPOSITE: Record<TooltipPlacement, TooltipPlacement> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

/**
 * Place a tooltip of `tip` size beside `anchor`, on `want` when it fits and on the
 * opposite side when it does not (as MUI's Popper flips). When neither side fits, the
 * one with more room is used. Along the other axis the tooltip is centred on the
 * anchor, then kept inside the viewport, and the arrow slides so it still points at
 * the anchor's centre.
 */
export function placeTooltip(
  anchor: Box, tip: Size, want: TooltipPlacement, viewport: Size,
  { gap = 8, margin = 8, arrowInset = 10 }: PlaceOptions = {},
): TooltipPosition {
  const room: Record<TooltipPlacement, number> = {
    top:    anchor.top - gap - margin,
    bottom: viewport.height - (anchor.top + anchor.height) - gap - margin,
    left:   anchor.left - gap - margin,
    right:  viewport.width - (anchor.left + anchor.width) - gap - margin,
  };
  const need = (p: TooltipPlacement) => (p === 'top' || p === 'bottom' ? tip.height : tip.width);
  const fits = (p: TooltipPlacement) => room[p] >= need(p);

  const placement = fits(want) ? want
    : fits(OPPOSITE[want]) ? OPPOSITE[want]
    : room[OPPOSITE[want]] > room[want] ? OPPOSITE[want] : want;

  const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi));
  const vertical = placement === 'top' || placement === 'bottom';

  let left: number;
  let top: number;
  let arrow: number;
  if (vertical) {
    top  = placement === 'top' ? anchor.top - gap - tip.height : anchor.top + anchor.height + gap;
    left = clamp(anchor.left + anchor.width / 2 - tip.width / 2, margin, viewport.width - margin - tip.width);
    arrow = clamp(anchor.left + anchor.width / 2 - left, arrowInset, tip.width - arrowInset);
  } else {
    left = placement === 'left' ? anchor.left - gap - tip.width : anchor.left + anchor.width + gap;
    top  = clamp(anchor.top + anchor.height / 2 - tip.height / 2, margin, viewport.height - margin - tip.height);
    arrow = clamp(anchor.top + anchor.height / 2 - top, arrowInset, tip.height - arrowInset);
  }
  return { placement, left, top, arrow };
}
