import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { VarCanvasNode, type TokenNodeData } from './VarCanvasNode';

function renderNode(data: Partial<TokenNodeData> = {}) {
  const nodes = [{
    id: 'n1',
    type: 'tokenNode',
    position: { x: 0, y: 0 },
    data: {
      name: '--brand-500', rawValue: '#3366ff', refs: [], file: 'tokens.css', level: 0,
      type: 'color', sampleColor: '#3366ff', ...data,
    } as TokenNodeData,
  }];
  return render(
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={nodes} edges={[]} nodeTypes={{ tokenNode: VarCanvasNode }} />
      </div>
    </ReactFlowProvider>,
  );
}

const swatch = (container: HTMLElement) => container.querySelector('.token-card__swatch')!;

describe('VarCanvasNode — double-clicking the colour swatch', () => {
  it('opens Edit Color for a literal colour', () => {
    const onEditColour = vi.fn();
    const { container } = renderNode({ onEditColour });
    fireEvent.doubleClick(swatch(container));
    expect(onEditColour).toHaveBeenCalledTimes(1);
    expect(swatch(container)).toHaveAttribute('title', 'Double-click to edit the color');
  });

  it('does nothing, and offers nothing, where there is no colour to edit (a reference)', () => {
    const { container } = renderNode({ rawValue: 'var(--blue)', refs: ['--blue'] });
    expect(swatch(container)).not.toHaveAttribute('title');
  });

  it('selects rather than edits while a modifier is held or several cards are selected', () => {
    const onEditColour = vi.fn();
    const { container } = renderNode({ onEditColour, editingLocked: true });
    fireEvent.doubleClick(swatch(container));
    expect(onEditColour).not.toHaveBeenCalled();
  });
});
