import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  layoutAfterDrag, useSidebarLayout, widthOf,
  SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH, SIDEBAR_SNAP_WIDTH,
} from './sidebarLayout';

describe('layoutAfterDrag', () => {
  it('keeps the width the pointer asks for, within the limits', () => {
    expect(layoutAfterDrag(200)).toEqual({ collapsed: false, openWidth: 200 });
    expect(layoutAfterDrag(999)).toEqual({ collapsed: false, openWidth: SIDEBAR_MAX_WIDTH });
  });

  it('holds at the narrowest open width until the pointer passes the snap point, then collapses', () => {
    expect(layoutAfterDrag(SIDEBAR_SNAP_WIDTH)).toEqual({ collapsed: false, openWidth: SIDEBAR_MIN_WIDTH });
    expect(layoutAfterDrag(SIDEBAR_SNAP_WIDTH - 1).collapsed).toBe(true);
  });

  it('draws the strip, not the open width, when collapsed', () => {
    expect(widthOf({ collapsed: true, openWidth: 200 })).toBe(SIDEBAR_COLLAPSED_WIDTH);
    expect(widthOf({ collapsed: false, openWidth: 200 })).toBe(200);
  });
});

describe('useSidebarLayout', () => {
  it('starts open at the width it is given', () => {
    const { result } = renderHook(() => useSidebarLayout(180));
    expect(result.current).toMatchObject({ width: 180, collapsed: false });
  });

  it('toggles to the strip and back to the width it had', () => {
    const { result } = renderHook(() => useSidebarLayout(180));
    act(() => result.current.toggle());
    expect(result.current).toMatchObject({ width: SIDEBAR_COLLAPSED_WIDTH, collapsed: true });
    act(() => result.current.toggle());
    expect(result.current).toMatchObject({ width: 180, collapsed: false });
  });

  it('follows a drag, and snaps to the strip once pulled past the snap point', () => {
    const { result } = renderHook(() => useSidebarLayout(180));
    const { onResizeStart, onResize } = result.current.grip;
    act(() => onResizeStart());
    act(() => onResize(-20));
    expect(result.current.width).toBe(160);
    act(() => onResize(-30));                 // 130: still open, at its narrowest
    expect(result.current).toMatchObject({ width: SIDEBAR_MIN_WIDTH, collapsed: false });
    act(() => onResize(-30));                 // 100: past the snap point
    expect(result.current).toMatchObject({ width: SIDEBAR_COLLAPSED_WIDTH, collapsed: true });
  });

  it('opens again when the pointer comes back out, and remembers where it was before it collapsed', () => {
    const { result } = renderHook(() => useSidebarLayout(180));
    const { onResizeStart, onResize } = result.current.grip;
    act(() => onResizeStart());
    act(() => onResize(-150));                // well past the snap point
    expect(result.current.collapsed).toBe(true);
    act(() => onResize(+30));                 // the pointer is at 94 (it cannot go below the strip): still short of the snap point
    expect(result.current.collapsed).toBe(true);
    act(() => onResize(+30));                 // 124: opens, at its narrowest
    expect(result.current).toMatchObject({ width: SIDEBAR_MIN_WIDTH, collapsed: false });
  });

  it('does not lose the pointer to the limits: dragging back out of the maximum is followed at once', () => {
    const { result } = renderHook(() => useSidebarLayout(280));
    const { onResizeStart, onResize } = result.current.grip;
    act(() => onResizeStart());
    act(() => onResize(+500));                // far past the maximum
    expect(result.current.width).toBe(SIDEBAR_MAX_WIDTH);
    act(() => onResize(-40));
    expect(result.current.width).toBe(SIDEBAR_MAX_WIDTH - 40);
  });

  it('starts a drag from the strip, not from the width it had when open', () => {
    const { result } = renderHook(() => useSidebarLayout(200));
    act(() => result.current.toggle());
    const { onResizeStart, onResize } = result.current.grip;
    act(() => onResizeStart());
    act(() => onResize(+20));                 // 64 + 20 = 84: not yet past the snap point
    expect(result.current.collapsed).toBe(true);
    act(() => onResize(+30));                 // 114
    expect(result.current).toMatchObject({ collapsed: false, width: SIDEBAR_MIN_WIDTH });
  });
});
