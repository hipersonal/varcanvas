import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { ConverterNode, type ConverterNodeData } from './ConverterNode';

function renderNode(data: Partial<ConverterNodeData> = {}) {
  const nodes = [{
    id: 'c1',
    type: 'converter',
    position: { x: 0, y: 0 },
    data: { label: 'Set Reversal', detail: 'global-blue-*', ...data } as ConverterNodeData,
  }];
  return render(
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={nodes} edges={[]} nodeTypes={{ converter: ConverterNode }} />
      </div>
    </ReactFlowProvider>,
  );
}

describe('ConverterNode', () => {
  it('names the transform and what it reads', () => {
    renderNode();
    expect(screen.getByText('Set Reversal')).toBeInTheDocument();
    expect(screen.getByText('global-blue-*')).toBeInTheDocument();
  });

  it('omits the detail line when there is nothing to show', () => {
    renderNode({ detail: undefined });
    expect(screen.getByText('Set Reversal')).toBeInTheDocument();
    expect(screen.queryByText('global-blue-*')).not.toBeInTheDocument();
  });

  it('has one connector each side — it reads one set and writes another', () => {
    const { container } = renderNode();
    const handles = [...container.querySelectorAll('.react-flow__handle')]
      .map(h => (h as HTMLElement).dataset.handleid);
    expect(handles).toEqual(['target', 'source']);
  });

  it('has nothing to fold, so it draws no expand / collapse control', () => {
    const { container } = renderNode();
    expect(screen.getByText('Set Reversal')).toBeInTheDocument();
    expect(container.querySelector('.card-toggle')).toBeNull();
    expect(container.querySelector('button')).toBeNull();
  });
});

describe('ConverterNode — status', () => {
  it('stays quiet while the converter is in sync', () => {
    renderNode();
    expect(screen.queryByText(/steps? to update|Paused|not found/)).not.toBeInTheDocument();
  });

  it('says what needs attention', () => {
    renderNode({ status: { text: 'Out of date · 2 steps to update', tone: 'warn' } });
    // React Flow keeps a node hidden until it is measured, so a role query would skip it.
    expect(screen.getByText('Out of date · 2 steps to update')).toHaveAttribute('role', 'status');
  });
});
