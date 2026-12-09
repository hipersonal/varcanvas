import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColumnSeparator } from './ColumnSeparator';

afterEach(() => {
  document.body.style.cursor     = '';
  document.body.style.userSelect = '';
});

/** Drag the rule from x0 to x1, in one move plus release. */
function drag(el: Element, from: number, to: number) {
  fireEvent.mouseDown(el, { clientX: from });
  fireEvent.mouseMove(window, { clientX: to });
  fireEvent.mouseUp(window);
}

describe('ColumnSeparator — resizing', () => {
  it('reports the drag distance, so the column follows the pointer', () => {
    const onResize = vi.fn();
    render(<ColumnSeparator onResize={onResize} />);
    drag(screen.getByRole('separator'), 100, 140);
    expect(onResize).toHaveBeenCalledWith(40);
  });

  it('reports each move relative to the last, not to the start', () => {
    const onResize = vi.fn();
    render(<ColumnSeparator onResize={onResize} />);
    const rule = screen.getByRole('separator');
    fireEvent.mouseDown(rule, { clientX: 0 });
    fireEvent.mouseMove(window, { clientX: 10 });
    fireEvent.mouseMove(window, { clientX: 25 });
    fireEvent.mouseUp(window);
    expect(onResize.mock.calls.map(c => c[0])).toEqual([10, 15]);
  });

  it('stops tracking the pointer once released', () => {
    const onResize = vi.fn();
    render(<ColumnSeparator onResize={onResize} />);
    drag(screen.getByRole('separator'), 0, 20);
    onResize.mockClear();
    fireEvent.mouseMove(window, { clientX: 500 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it('restores the cursor after a drag', () => {
    render(<ColumnSeparator onResize={vi.fn()} />);
    const rule = screen.getByRole('separator');
    fireEvent.mouseDown(rule, { clientX: 0 });
    expect(document.body.style.cursor).toBe('col-resize');
    fireEvent.mouseUp(window);
    expect(document.body.style.cursor).toBe('');
  });

  it('is grabbable down its whole length, not just at a tab', () => {
    // The rule element spans the gap between the two buttons — the regression
    // this component exists to fix was a 56px hover-only target.
    const { container } = render(<ColumnSeparator onResize={vi.fn()} />);
    const rule = screen.getByRole('separator');
    expect(rule.style.flex).toBe('1 1 0%');   // jsdom expands the shorthand
    expect(container.firstElementChild).toHaveStyle({ top: '0px', bottom: '0px' });
  });
});

describe('ColumnSeparator — adding a column', () => {
  it('offers the button at both ends, within reach on a tall canvas', () => {
    render(<ColumnSeparator onResize={vi.fn()} onAddColumn={vi.fn()} />);
    expect(screen.getAllByRole('button', { name: /add a column|add column/i })).toHaveLength(2);
  });

  it('adds a column when either end is clicked', async () => {
    const onAddColumn = vi.fn();
    render(<ColumnSeparator onResize={vi.fn()} onAddColumn={onAddColumn} />);
    const [top, bottom] = screen.getAllByRole('button', { name: /add column/i });
    await userEvent.click(top);
    await userEvent.click(bottom);
    expect(onAddColumn).toHaveBeenCalledTimes(2);
  });

  it('never starts a resize from the button', () => {
    const onResize = vi.fn();
    render(<ColumnSeparator onResize={onResize} onAddColumn={vi.fn()} />);
    const [top] = screen.getAllByRole('button', { name: /add column/i });
    fireEvent.mouseDown(top, { clientX: 0 });
    fireEvent.mouseMove(window, { clientX: 60 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it('shows no button where a column cannot be added', () => {
    render(<ColumnSeparator onResize={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /add column/i })).not.toBeInTheDocument();
    // The rule still spans the full height, so spacing does not jump.
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it('says where the column will land', () => {
    render(<ColumnSeparator onResize={vi.fn()} onAddColumn={vi.fn()} addLabel="Add a column" />);
    expect(screen.getAllByTitle('Add a column')).toHaveLength(2);
  });
});

describe('ColumnSeparator — presence', () => {
  const root = (c: HTMLElement) => c.querySelector('[data-column-separator]') as HTMLElement;

  it('sits back at rest so a multi-column canvas is not fenced into lanes', () => {
    const { container } = render(<ColumnSeparator onResize={vi.fn()} />);
    expect(Number(root(container).style.opacity)).toBeLessThan(0.5);
  });

  it('comes to full strength on hover', () => {
    const { container } = render(<ColumnSeparator onResize={vi.fn()} />);
    fireEvent.mouseEnter(root(container));
    expect(root(container).style.opacity).toBe('1');
  });

  it('takes the accent colour on hover, and drops it on leave', () => {
    const { container } = render(<ColumnSeparator onResize={vi.fn()} />);
    const rule = () => screen.getByRole('separator').firstElementChild as HTMLElement;
    expect(rule().style.background).toContain('--outline-sidebars');

    fireEvent.mouseEnter(root(container));
    expect(rule().style.background).toContain('--seed-primary');

    fireEvent.mouseLeave(root(container));
    expect(rule().style.background).toContain('--outline-sidebars');
  });

  it('stays at full strength while dragging, even once the pointer leaves', () => {
    const { container } = render(<ColumnSeparator onResize={vi.fn()} />);
    fireEvent.mouseDown(screen.getByRole('separator'), { clientX: 0 });
    fireEvent.mouseLeave(root(container));
    expect(root(container).style.opacity).toBe('1');
    fireEvent.mouseUp(window);
  });

  it('brings the add button up with it rather than leaving it stranded', () => {
    const { container } = render(<ColumnSeparator onResize={vi.fn()} onAddColumn={vi.fn()} />);
    const btn = () => screen.getAllByRole('button', { name: /add column/i })[0];
    // Read the shorthand: jsdom leaves borderColor empty when `border` is set.
    expect(btn().style.border).toContain('--outline-subdued');
    fireEvent.mouseEnter(root(container));
    expect(btn().style.border).toContain('--seed-primary');
  });
});

describe('ColumnSeparator — no onResize (the leading edge before column 0)', () => {
  it('renders no resize handle at all', () => {
    render(<ColumnSeparator onAddColumn={vi.fn()} />);
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  });

  it('still offers the add-column buttons', () => {
    render(<ColumnSeparator onAddColumn={vi.fn()} addLabel="Add a column before" />);
    expect(screen.getAllByRole('button', { name: 'Add a column before' })).toHaveLength(2);
  });

  it('ignores a mousedown on the rule — there is nothing to drag', () => {
    const { container } = render(<ColumnSeparator onAddColumn={vi.fn()} />);
    const rule = container.querySelector('[data-column-separator] > div:nth-child(2)') as HTMLElement;
    fireEvent.mouseDown(rule, { clientX: 0 });
    fireEvent.mouseMove(window, { clientX: 100 });
    fireEvent.mouseUp(window);
    // No crash, and no lingering drag cursor — beginResize bailed out immediately.
    expect(document.body.style.cursor).toBe('');
  });
});
