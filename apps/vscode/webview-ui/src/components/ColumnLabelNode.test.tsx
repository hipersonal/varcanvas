import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { ColumnLabelNode, type ColumnLabelData } from './ColumnLabelNode';

function renderNode(data: Partial<ColumnLabelData> = {}) {
  const nodes = [{
    id: '__col-1',
    type: 'columnLabel',
    position: { x: 0, y: 0 },
    data: { label: 'Semantic', level: 1, ...data } as ColumnLabelData,
  }];
  return render(
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={nodes} edges={[]} nodeTypes={{ columnLabel: ColumnLabelNode }} />
      </div>
    </ReactFlowProvider>,
  );
}

describe('ColumnLabelNode', () => {
  it('renders the label via ColumnHeader', () => {
    renderNode();
    expect(screen.getByText('Semantic')).toBeInTheDocument();
  });

  // ── VAR-81: columnTargetPath is only forwarding — ColumnHeader.test.tsx
  //    covers the dropdown's own behaviour in depth.

  // The target folder under the title is hidden for now (see ColumnHeader.tsx); these come back with it.
  it.skip('forwards targetPath/targetPathOptions to ColumnHeader', () => {
    renderNode({ targetPathOptions: ['/design-system/tokens/semantic'] });
    expect(screen.getByText('/design-system/tokens/semantic')).toBeInTheDocument();
  });

  it('omits the target-path row when no options are given', () => {
    renderNode();
    expect(screen.queryByTitle(/target folder/)).not.toBeInTheDocument();
  });

  it.skip('reports the picked path through onTargetPathChange', async () => {
    const onTargetPathChange = vi.fn();
    renderNode({
      targetPathOptions: ['/design-system/tokens/semantic', '/design-system/tokens/component'],
      onTargetPathChange,
    });
    await userEvent.click(screen.getByTitle(/target folder/));
    await userEvent.click(screen.getByRole('button', { name: '/design-system/tokens/component' }));
    expect(onTargetPathChange).toHaveBeenCalledWith('/design-system/tokens/component');
  });
});
