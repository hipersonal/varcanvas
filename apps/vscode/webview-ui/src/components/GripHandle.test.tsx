import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { GripHandle } from './GripHandle';

afterEach(() => { document.body.style.cursor = ''; document.body.style.userSelect = ''; });

describe('GripHandle', () => {
  it('reports sideways movement by default', () => {
    const onResize = vi.fn();
    const { container } = render(<GripHandle onResize={onResize} />);
    fireEvent.mouseDown(container.firstElementChild!, { clientX: 10, clientY: 10 });
    fireEvent.mouseMove(window, { clientX: 35, clientY: 90 });
    fireEvent.mouseUp(window);
    expect(onResize).toHaveBeenCalledWith(25);
    expect(container.firstElementChild).toHaveStyle({ cursor: 'col-resize' });
  });

  it('reports vertical movement on the y axis, with a row-resize cursor', () => {
    const onResize = vi.fn();
    const { container } = render(<GripHandle axis="y" onResize={onResize} />);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar).toHaveStyle({ cursor: 'row-resize', height: '4px' });
    fireEvent.mouseDown(bar, { clientX: 10, clientY: 100 });
    expect(document.body.style.cursor).toBe('row-resize');
    fireEvent.mouseMove(window, { clientX: 99, clientY: 70 });
    fireEvent.mouseMove(window, { clientX: 99, clientY: 75 });
    fireEvent.mouseUp(window);
    expect(onResize.mock.calls.map(c => c[0])).toEqual([-30, 5]);   // each move relative to the last
    expect(document.body.style.cursor).toBe('');
  });

  it('says when a drag begins, and marks the page as resizing until it ends', () => {
    const onResizeStart = vi.fn();
    const { container } = render(<GripHandle onResize={() => {}} onResizeStart={onResizeStart} />);
    fireEvent.mouseDown(container.firstElementChild!, { clientX: 10, clientY: 10 });
    expect(onResizeStart).toHaveBeenCalledTimes(1);
    expect(document.body).toHaveClass('is-resizing');
    fireEvent.mouseUp(window);
    expect(document.body).not.toHaveClass('is-resizing');
  });

  it('can be moved with the arrow keys, Shift for a bigger step', () => {
    const onResize = vi.fn();
    const onResizeStart = vi.fn();
    const { getByRole } = render(<GripHandle label="Resize sidebar" onResize={onResize} onResizeStart={onResizeStart} />);
    const bar = getByRole('separator', { name: 'Resize sidebar' });
    expect(bar).toHaveAttribute('aria-orientation', 'vertical');
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    fireEvent.keyDown(bar, { key: 'ArrowLeft', shiftKey: true });
    fireEvent.keyDown(bar, { key: 'Enter' });
    expect(onResize.mock.calls.map(c => c[0])).toEqual([8, -32]);
    expect(onResizeStart).toHaveBeenCalledTimes(2);
  });

  it('answers up and down on the y axis', () => {
    const onResize = vi.fn();
    const { getByRole } = render(<GripHandle axis="y" onResize={onResize} />);
    const bar = getByRole('separator');
    expect(bar).toHaveAttribute('aria-orientation', 'horizontal');
    fireEvent.keyDown(bar, { key: 'ArrowDown' });
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(onResize.mock.calls.map(c => c[0])).toEqual([8]);
  });
});
