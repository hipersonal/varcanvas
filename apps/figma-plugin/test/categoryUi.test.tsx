import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/ui/App';

// The view is set through the canvas's own hook, so the call can be seen: which cards it was worked out
// for (`getNodesBounds`) and what it was set to.
const setViewport = vi.fn();
const getNodesBounds = vi.fn((_ids: string[]) => ({ x: 0, y: 0, width: 240, height: 58 }));
vi.mock('@xyflow/react', async importOriginal => {
  const real = await importOriginal<typeof import('@xyflow/react')>();
  return { ...real, useReactFlow: () => ({ ...real.useReactFlow(), setViewport, getNodesBounds }) };
});
const framed = () => getNodesBounds.mock.calls.at(-1)![0];

const field = () => screen.getByRole('textbox', { name: /filter tokens by name/i });
const category = (label: string) => screen.getByRole('button', { name: label });
const shown = (name: string) => screen.queryByText(name) !== null;
beforeEach(() => { setViewport.mockClear(); getNodesBounds.mockClear(); });

describe('the sidebar', () => {
  it('lists Figma\'s variable types, and no files', () => {
    render(<App />);
    for (const label of ['Color', 'Sets', 'Number', 'String', 'Boolean', 'Timing', 'Easing']) {
      expect(category(label)).toBeInTheDocument();
    }
    expect(screen.queryByText(/^files$/i)).not.toBeInTheDocument();
    for (const css of ['Composite', 'Effects', 'Selectors', 'Spacing (px/pts)']) { expect(screen.queryByRole('button', { name: css })).toBeNull(); }
  });

  it('filters the canvas to the category picked, and back to everything when it is clicked again', () => {
    render(<App />);
    expect(shown('Variables/btn-bg')).toBe(true);
    fireEvent.click(category('Boolean'));
    expect(category('Boolean')).toHaveAttribute('aria-pressed', 'true');
    expect(shown('Variables/btn-bg')).toBe(false);          // the sample is all colours
    fireEvent.click(category('Color'));
    expect(category('Boolean')).toHaveAttribute('aria-pressed', 'false');   // a plain click replaces
    expect(category('Color')).toHaveAttribute('aria-pressed', 'true');
    expect(shown('Variables/btn-bg')).toBe(true);
    fireEvent.click(category('Color'));
    expect(shown('Variables/btn-bg')).toBe(true);           // nothing picked: everything
    expect(category('Color')).toHaveAttribute('aria-pressed', 'false');
  });

  it('filters on several categories together with Cmd or Ctrl held', () => {
    render(<App />);
    fireEvent.click(category('Boolean'), { metaKey: true });
    fireEvent.click(category('Color'), { ctrlKey: true });
    expect(category('Boolean')).toHaveAttribute('aria-pressed', 'true');
    expect(category('Color')).toHaveAttribute('aria-pressed', 'true');
    expect(shown('Variables/btn-bg')).toBe(true);
    fireEvent.click(category('Color'), { metaKey: true });
    expect(category('Color')).toHaveAttribute('aria-pressed', 'false');
    expect(shown('Variables/btn-bg')).toBe(false);
    fireEvent.click(category('Number'));          // a plain click drops the rest
    expect(category('Boolean')).toHaveAttribute('aria-pressed', 'false');
  });

  it('combines with the keyword search', () => {
    render(<App />);
    fireEvent.click(category('Color'));
    fireEvent.change(field(), { target: { value: 'btn' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(shown('Variables/btn-bg')).toBe(true);
    expect(shown('Variables/brand-primary')).toBe(false);
  });
});

describe('the minimap', () => {
  it('is on the canvas, with the zoom controls', () => {
    render(<App />);
    expect(document.getElementById('ta-minimap')).not.toBeNull();
    expect(screen.getByTitle('Reset zoom to 100%')).toBeInTheDocument();
  });
});

describe('zooming to what a filter leaves', () => {
  it('frames the cards that are left when a keyword is committed', async () => {
    render(<App />);
    fireEvent.change(field(), { target: { value: 'btn' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    await waitFor(() => expect(setViewport).toHaveBeenCalled());
    expect(framed()).toEqual(['--btn-bg']);
    expect(setViewport.mock.calls.at(-1)![1]).toMatchObject({ duration: 400 });
  });

  it('frames them again when a category is picked, and when the filter is lifted', async () => {
    render(<App />);
    fireEvent.click(category('Color'));
    await waitFor(() => expect(setViewport).toHaveBeenCalledTimes(1));
    fireEvent.click(category('Color'));
    await waitFor(() => expect(setViewport).toHaveBeenCalledTimes(2));
    expect([...framed()].sort()).toEqual(['--brand-primary', '--btn-bg', '--color-blue']);
  });

  it('does not move the view for text that is only being typed, nor when the canvas first opens', async () => {
    render(<App />);
    fireEvent.change(field(), { target: { value: 'btn' } });
    await new Promise(r => setTimeout(r, 300));
    expect(setViewport).not.toHaveBeenCalled();
  });

  it('does not frame an empty canvas', async () => {
    render(<App />);
    fireEvent.click(category('Boolean'));
    await new Promise(r => setTimeout(r, 300));
    expect(setViewport).not.toHaveBeenCalled();
  });
});

describe('the view that frames some cards', () => {
  it('zooms in on a card, to 100% and no further, so a view zoomed out can come back in', async () => {
    const { viewFor } = await import('../src/ui/PluginCanvas');
    expect(viewFor({ x: 0, y: 0, width: 240, height: 58 }, 900, 700).zoom).toBe(1);
  });

  it('zooms out for cards that do not fit at 100%, but not past the canvas\'s limit', async () => {
    const { viewFor } = await import('../src/ui/PluginCanvas');
    const some = viewFor({ x: 0, y: 0, width: 2400, height: 1500 }, 900, 700).zoom;
    expect(some).toBeLessThan(1);
    expect(viewFor({ x: 0, y: 0, width: 240000, height: 150000 }, 900, 700).zoom).toBe(0.2);
  });

  it('centres what it frames', async () => {
    const { viewFor } = await import('../src/ui/PluginCanvas');
    const v = viewFor({ x: 0, y: 0, width: 240, height: 58 }, 900, 700);
    expect(v.x + (240 / 2) * v.zoom).toBeCloseTo(450);
    expect(v.y + (58 / 2) * v.zoom).toBeCloseTo(350);
  });
});

describe('carryOver', () => {
  it('keeps what React Flow learned about a card across a rebuild: its size and whether it is selected', async () => {
    const { carryOver } = await import('../src/ui/PluginCanvas');
    const prev = [{ id: 'a', position: { x: 0, y: 0 }, data: {}, measured: { width: 240, height: 59 }, selected: true }];
    const next = [{ id: 'a', position: { x: 5, y: 5 }, data: { v: 2 } }, { id: 'b', position: { x: 0, y: 0 }, data: {} }];
    const out = carryOver(next, prev);
    expect(out[0]).toMatchObject({ position: { x: 5, y: 5 }, data: { v: 2 }, measured: { width: 240, height: 59 }, selected: true });
    expect(out[1]).toEqual(next[1]);
  });

  it('forgets a size that was measured for a card that is now expected to be another size', async () => {
    const { carryOver } = await import('../src/ui/PluginCanvas');
    const prev = [{ id: 'a', position: { x: 0, y: 0 }, data: {}, initialWidth: 240, initialHeight: 58, measured: { width: 240, height: 58 } }];
    const next = [{ id: 'a', position: { x: 0, y: 0 }, data: {}, initialWidth: 240, initialHeight: 200, measured: { width: 240, height: 200 } }];
    expect(carryOver(next, prev)[0].measured).toEqual({ width: 240, height: 200 });
  });

  it('adds nothing for a card that was not there, or had no size yet', async () => {
    const { carryOver } = await import('../src/ui/PluginCanvas');
    const out = carryOver([{ id: 'a', position: { x: 0, y: 0 }, data: {} }], [{ id: 'a', position: { x: 0, y: 0 }, data: {} }]);
    expect(out[0]).not.toHaveProperty('measured');
    expect(out[0]).not.toHaveProperty('selected');
  });
});
