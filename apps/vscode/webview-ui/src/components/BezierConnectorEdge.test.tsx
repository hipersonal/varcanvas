// The buttons on a connector: a green one to add a token between its ends, and the one that
// severs it, which needs Alt held.
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Position, type Edge, type EdgeProps } from '@xyflow/react';
import { BezierConnectorEdge, type EdgeData } from './BezierConnectorEdge';

// React Flow lays out nothing in jsdom, so its label portal is stood in for by a plain wrapper.
vi.mock('@xyflow/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@xyflow/react')>()),
  EdgeLabelRenderer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

function connector(data: Partial<EdgeData>) {
  const props = {
    id: 'e', source: 'a', target: 'b', sourceHandleId: 'source', targetHandleId: 'target',
    sourceX: 0, sourceY: 0, targetX: 300, targetY: 0,
    sourcePosition: Position.Right, targetPosition: Position.Left,
    data: { onDelete: vi.fn(), ...data },
  } as unknown as EdgeProps<Edge<EdgeData>>;
  return render(<svg><BezierConnectorEdge {...props} /></svg>);
}
const hover = (container: HTMLElement) => fireEvent.mouseEnter(container.querySelector('path.react-flow__edge-path')!);

describe('the buttons on a connector', () => {
  it('offers to add a token between the ends, and no delete, while the pointer is on it', () => {
    const onBridge = vi.fn();
    const { container } = connector({ onBridge });
    hover(container);
    fireEvent.click(screen.getByRole('button', { name: /add a token between/i }));
    expect(onBridge).toHaveBeenCalledWith('e', 'a', 'b');
    expect(container.querySelector('.edge-btn--delete')).toBeNull();
  });

  it('shows the delete button only while Alt is held, in its place', () => {
    const onDelete = vi.fn();
    const { container } = connector({ onBridge: vi.fn(), onDelete });
    hover(container);
    fireEvent.keyDown(window, { key: 'Alt', altKey: true });
    expect(container.querySelector('.edge-btn--create')).toBeNull();
    fireEvent.click(screen.getByTitle('Sever connection'));
    expect(onDelete).toHaveBeenCalledWith('e', 'a', 'b');
    fireEvent.keyUp(window, { key: 'Alt', altKey: false });
    expect(container.querySelector('.edge-btn--delete')).toBeNull();
    expect(container.querySelector('.edge-btn--create')).not.toBeNull();
  });

  it('is one button that stays put as Alt goes down and up, so its plus can turn into the cross and back', () => {
    const { container } = connector({ onBridge: vi.fn() });
    hover(container);
    const button = container.querySelector('.edge-btn')!;
    const icon = button.querySelector('.edge-btn__icon');
    fireEvent.keyDown(window, { key: 'Alt', altKey: true });
    expect(container.querySelector('.edge-btn')).toBe(button);
    expect(button).toHaveClass('edge-btn--delete');
    expect(button.querySelector('.edge-btn__icon')).toBe(icon);
    fireEvent.keyUp(window, { key: 'Alt', altKey: false });
    expect(container.querySelector('.edge-btn')).toBe(button);
    expect(button).toHaveClass('edge-btn--create');
  });

  it('has no button to add a token where nothing can go between the ends', () => {
    const { container } = connector({});
    hover(container);
    expect(container.querySelector('.edge-btn')).toBeNull();
  });

  it('still offers to sever there while Alt is held', () => {
    const { container } = connector({});
    hover(container);
    fireEvent.keyDown(window, { key: 'Alt', altKey: true });
    expect(screen.getByTitle('Sever connection')).toBeInTheDocument();
  });
});

describe('a connector on a loop', () => {
  const stroke = (container: HTMLElement) => (container.querySelector('path.react-flow__edge-path') as SVGPathElement).style.stroke;

  it('is drawn in the danger colour, and keeps it when hovered', () => {
    const { container } = connector({ converterId: 'c1', loop: true });
    expect(stroke(container)).toBe('var(--edge-stroke-loop)');
    hover(container);
    expect(stroke(container)).toBe('var(--edge-stroke-loop)');
  });

  it('says what is wrong on hover', () => {
    const { container } = connector({ converterId: 'c1', loop: true });
    expect(container.querySelector('title')?.textContent).toMatch(/loop/i);
  });

  it('leaves other connectors in their own colour', () => {
    const { container } = connector({ converterId: 'c1' });
    expect(stroke(container)).toBe('var(--edge-stroke-default)');
    expect(container.querySelector('title')).toBeNull();
  });
});

describe('a connector while the @import chains are shown', () => {
  const stroke = (container: HTMLElement) => (container.querySelector('path.react-flow__edge-path') as SVGPathElement).style.stroke;

  it('steps back, and comes forward under the pointer', () => {
    const { container } = connector({ muted: true });
    expect(stroke(container)).toBe('var(--edge-stroke-muted)');
    hover(container);
    expect(stroke(container)).toBe('var(--edge-stroke-default)');
  });

  it('stays in the danger colour on a loop', () => {
    const { container } = connector({ muted: true, loop: true });
    expect(stroke(container)).toBe('var(--edge-stroke-loop)');
  });
});
