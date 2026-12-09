import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WINDOW_LIMITS } from '../src/shared/protocol';
import { ResizeHandle, sizeAfterDrag } from '../src/ui/ResizeHandle';

const setWindow = (w: number, h: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
};
beforeEach(() => setWindow(900, 600));
afterEach(() => setWindow(1024, 768));

describe('sizeAfterDrag', () => {
  it('adds how far the pointer moved to where the window started', () => {
    expect(sizeAfterDrag({ width: 900, height: 600 }, 50, -30)).toEqual({ width: 950, height: 570 });
  });

  it('stays inside the limits', () => {
    expect(sizeAfterDrag({ width: 900, height: 600 }, -5000, -5000)).toEqual({ width: WINDOW_LIMITS.minWidth, height: WINDOW_LIMITS.minHeight });
    expect(sizeAfterDrag({ width: 900, height: 600 }, 1e6, 1e6)).toEqual({ width: WINDOW_LIMITS.maxWidth, height: WINDOW_LIMITS.maxHeight });
  });
});

describe('ResizeHandle', () => {
  const handle = () => screen.getByRole('separator', { name: 'Resize window' });

  it('asks for a size as the pointer drags, measured on the screen', () => {
    const onResize = vi.fn();
    render(<ResizeHandle onResize={onResize} />);
    fireEvent.pointerDown(handle(), { screenX: 100, screenY: 100, pointerId: 1 });
    fireEvent.pointerMove(handle(), { screenX: 150, screenY: 130, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(950, 630);
    fireEvent.pointerMove(handle(), { screenX: 60, screenY: 100, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(860, 600);
  });

  it('does not ask twice for the same size', () => {
    const onResize = vi.fn();
    render(<ResizeHandle onResize={onResize} />);
    fireEvent.pointerDown(handle(), { screenX: 0, screenY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle(), { screenX: 20, screenY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle(), { screenX: 20, screenY: 0, pointerId: 1 });
    expect(onResize).toHaveBeenCalledTimes(1);
  });

  it('keeps to the limits however far the pointer goes', () => {
    const onResize = vi.fn();
    render(<ResizeHandle onResize={onResize} />);
    fireEvent.pointerDown(handle(), { screenX: 500, screenY: 500, pointerId: 1 });
    fireEvent.pointerMove(handle(), { screenX: -9000, screenY: -9000, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(WINDOW_LIMITS.minWidth, WINDOW_LIMITS.minHeight);
  });

  it('does nothing when the pointer moves without being held, or after it is released', () => {
    const onResize = vi.fn();
    render(<ResizeHandle onResize={onResize} />);
    fireEvent.pointerMove(handle(), { screenX: 50, screenY: 50, pointerId: 1 });
    fireEvent.pointerDown(handle(), { screenX: 0, screenY: 0, pointerId: 1 });
    fireEvent.pointerUp(handle(), { pointerId: 1 });
    fireEvent.pointerMove(handle(), { screenX: 80, screenY: 80, pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it('resizes from the keyboard: arrows by 20, with Shift by 100', () => {
    const onResize = vi.fn();
    render(<ResizeHandle onResize={onResize} />);
    fireEvent.keyDown(handle(), { key: 'ArrowRight' });
    expect(onResize).toHaveBeenLastCalledWith(920, 600);
    fireEvent.keyDown(handle(), { key: 'a' });
    expect(onResize).toHaveBeenCalledTimes(1);
  });

  it('builds each key on the size last asked for, since the window takes a moment to follow', () => {
    // The window stays 900x600 here, as it does until Figma has applied a request.
    const onResize = vi.fn();
    render(<ResizeHandle onResize={onResize} />);
    fireEvent.keyDown(handle(), { key: 'ArrowRight' });
    fireEvent.keyDown(handle(), { key: 'ArrowRight' });
    expect(onResize).toHaveBeenLastCalledWith(940, 600);
    fireEvent.keyDown(handle(), { key: 'ArrowDown', shiftKey: true });
    expect(onResize).toHaveBeenLastCalledWith(940, 700);   // the width is not lost
  });

  it('starts from the real window again after the handle loses focus', () => {
    const onResize = vi.fn();
    render(<ResizeHandle onResize={onResize} />);
    fireEvent.keyDown(handle(), { key: 'ArrowRight' });
    fireEvent.blur(handle());
    setWindow(1000, 650);
    fireEvent.keyDown(handle(), { key: 'ArrowRight' });
    expect(onResize).toHaveBeenLastCalledWith(1020, 650);
  });

  it('can be reached with the keyboard', () => {
    render(<ResizeHandle onResize={() => {}} />);
    expect(handle()).toHaveAttribute('tabindex', '0');
  });
});
