// The sidebar's width, shared by the VS Code webview and the Figma plugin.
//
// It is open (a width between MIN and MAX) or collapsed (a narrow strip that keeps
// each row's icon and count). Dragging the grip narrower than SNAP collapses it;
// dragging it back out past SNAP opens it again, at MIN or wider.

import { useCallback, useRef, useState } from 'react';

/** The collapsed strip: an icon and a count side by side. */
export const SIDEBAR_COLLAPSED_WIDTH = 64;
/** Narrowest the open sidebar goes: room for a label beside its icon and count. */
export const SIDEBAR_MIN_WIDTH = 136;
export const SIDEBAR_MAX_WIDTH = 300;
/** Dragged narrower than this, the sidebar collapses. Between the two widths above, so it takes a real pull. */
export const SIDEBAR_SNAP_WIDTH = 108;

export interface SidebarLayout {
  collapsed: boolean;
  /** The width of the open sidebar; kept while it is collapsed so opening it again restores it. */
  openWidth: number;
}

/**
 * Where the sidebar ends up when the grip has been dragged to `pointerWidth`, the
 * width the pointer asks for before any limit. Pure, so it can be tested.
 */
export function layoutAfterDrag(pointerWidth: number): SidebarLayout {
  return {
    collapsed: pointerWidth < SIDEBAR_SNAP_WIDTH,
    openWidth: Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, pointerWidth)),
  };
}

/** The width that is drawn. */
export function widthOf(layout: SidebarLayout): number {
  return layout.collapsed ? SIDEBAR_COLLAPSED_WIDTH : layout.openWidth;
}

/**
 * The sidebar's state, and what to give a `GripHandle` and the toggle button.
 * The callbacks are stable and read the latest state from refs: a grip keeps the
 * ones it had when it was grabbed, so they cannot close over state.
 */
export function useSidebarLayout(defaultWidth: number) {
  const [layout, setLayout] = useState<SidebarLayout>({ collapsed: false, openWidth: defaultWidth });
  const latest = useRef(layout);
  // Where the pointer asks the edge to be. It is kept apart from the drawn width, which stops at
  // the limits, so that dragging back out of a limit follows the pointer and not a width it never had.
  const pointerWidth = useRef(widthOf(layout));

  const commit = useCallback((next: SidebarLayout) => {
    if (next.collapsed === latest.current.collapsed && next.openWidth === latest.current.openWidth) { return; }
    latest.current = next;
    setLayout(next);
  }, []);

  const onResizeStart = useCallback(() => { pointerWidth.current = widthOf(latest.current); }, []);
  const onResize = useCallback((delta: number) => {
    pointerWidth.current = Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_COLLAPSED_WIDTH, pointerWidth.current + delta));
    commit(layoutAfterDrag(pointerWidth.current));
  }, [commit]);
  const toggle = useCallback(() => {
    commit({ ...latest.current, collapsed: !latest.current.collapsed });
  }, [commit]);

  return { width: widthOf(layout), collapsed: layout.collapsed, toggle, grip: { onResizeStart, onResize } };
}
