import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { CanvasCorner, HIDE_AFTER_MS } from './CanvasCorner';

// jsdom has no ResizeObserver; React Flow needs one to mount.
beforeEach(() => {
  vi.useFakeTimers();
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
afterEach(() => vi.useRealTimers());

const mount = () => render(
  <ReactFlowProvider>
    <div style={{ width: 400, height: 300 }}>
      <ReactFlow nodes={[]} edges={[]}>
        <CanvasCorner><div data-testid="controls" /></CanvasCorner>
      </ReactFlow>
    </div>
  </ReactFlowProvider>,
);

const corner  = () => document.querySelector('.canvas-corner')!;
const minimap = () => document.getElementById('ta-minimap')!;
const shown   = () => corner().classList.contains('is-visible') && minimap().classList.contains('is-visible');
const PIN_OFF = 'Hide the minimap and zoom controls when idle';
const PIN_ON  = 'Keep the minimap and zoom controls visible';

describe('CanvasCorner', () => {
  it('is pinned, and so shown, by default', () => {
    mount();
    expect(shown()).toBe(true);
    expect(screen.getByRole('button', { name: PIN_OFF })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('controls')).toBeInTheDocument();
  });

  it('shows and hides the controls and the minimap together', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: PIN_OFF }));   // unpin
    act(() => { vi.advanceTimersByTime(HIDE_AFTER_MS); });
    expect(corner().classList.contains('is-visible')).toBe(false);
    expect(minimap().classList.contains('is-visible')).toBe(false);
  });

  it('shows while hovered and fades out 3 s after the pointer leaves, once unpinned', () => {
    mount();
    fireEvent.mouseEnter(corner());                                   // the pointer is on it to click the pin
    fireEvent.click(screen.getByRole('button', { name: PIN_OFF }));
    fireEvent.mouseLeave(corner());
    act(() => { vi.advanceTimersByTime(HIDE_AFTER_MS - 1); });
    expect(shown()).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(corner().classList.contains('is-visible')).toBe(false);

    fireEvent.mouseEnter(corner());
    expect(shown()).toBe(true);
  });

  it('stays shown while pinned however long the canvas is left alone', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: PIN_OFF }));   // unpin
    act(() => { vi.advanceTimersByTime(HIDE_AFTER_MS); });
    fireEvent.mouseEnter(corner());
    fireEvent.click(screen.getByRole('button', { name: PIN_ON }));    // pin again
    fireEvent.mouseLeave(corner());
    act(() => { vi.advanceTimersByTime(HIDE_AFTER_MS * 2); });
    expect(shown()).toBe(true);
  });
});
