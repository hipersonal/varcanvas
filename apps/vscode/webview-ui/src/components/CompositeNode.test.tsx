import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import {
  CompositeNode, compositeHeight, partTargetId, partSourceId,
  type CompositeNodeData,
} from './CompositeNode';

// The shadow from the Figma reference (TokenFlowNode | card-shadow-fx).
const SHADOW_PARTS: CompositeNodeData['parts'] = [
  { role: 'offsetX', label: 'x-offset',      value: '0px' },
  { role: 'offsetY', label: 'y-offset',      value: '5px' },
  { role: 'blur',    label: 'blur-radius',   ref: '--shadow-blur-md' },
  { role: 'spread',  label: 'spread-radius', value: '0px' },
  { role: 'color',   label: 'shadow-color',  value: '#00000088' },
];

function renderNode(data: Partial<CompositeNodeData> = {}) {
  const nodes = [{
    id: 'n1',
    type: 'compositeNode',
    position: { x: 0, y: 0 },
    data: { name: '--card-shadow-fx', parts: SHADOW_PARTS, ...data } as CompositeNodeData,
  }];
  return render(
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={nodes} edges={[]} nodeTypes={{ compositeNode: CompositeNode }} />
      </div>
    </ReactFlowProvider>,
  );
}

describe('CompositeNode', () => {
  it('shows the token name without the leading dashes', () => {
    renderNode();
    expect(screen.getByText('card-shadow-fx')).toBeInTheDocument();
  });

  it('lists every parameter with its label and literal value', () => {
    renderNode();
    for (const p of SHADOW_PARTS.filter(p => p.value)) {
      expect(screen.getByText(p.label)).toBeInTheDocument();
      // `0px` is the honest value of two different parameters here, so the
      // assertion is "shown at least once", not "shown uniquely".
      expect(screen.getAllByText(p.value!).length).toBeGreaterThan(0);
    }
  });

  it('renders a bound parameter as the token it points at', () => {
    renderNode();
    expect(screen.getByText('→ shadow-blur-md')).toBeInTheDocument();
  });

  it('gives every parameter its own pair of handles, plus the card’s own', () => {
    const { container } = renderNode();
    for (const p of SHADOW_PARTS) {
      expect(container.querySelector(`[data-handleid="${partTargetId(p.role)}"]`)).not.toBeNull();
      expect(container.querySelector(`[data-handleid="${partSourceId(p.role)}"]`)).not.toBeNull();
    }
    // The composite is still one value in its own right.
    expect(container.querySelector('[data-handleid="target"]')).not.toBeNull();
    expect(container.querySelector('[data-handleid="source"]')).not.toBeNull();
  });

  it('hides the rows — and their handles — when collapsed', () => {
    const { container } = renderNode({ expanded: false });
    expect(screen.queryByText('blur-radius')).not.toBeInTheDocument();
    expect(container.querySelector(`[data-handleid="${partTargetId('blur')}"]`)).toBeNull();
    // The card keeps its own handles so edges to the whole token survive.
    expect(container.querySelector('[data-handleid="target"]')).not.toBeNull();
  });

  it('calls onToggleExpand when the chevron is clicked', async () => {
    const onToggleExpand = vi.fn();
    renderNode({ onToggleExpand });
    // Queried by label rather than by role: React Flow marks its node wrapper
    // aria-hidden, so getByRole cannot see anything inside a node.
    await userEvent.click(screen.getByLabelText(/collapse parameters/i));
    expect(onToggleExpand).toHaveBeenCalledTimes(1);
  });

  it('shows the mode heading only when one is given', () => {
    const { unmount } = renderNode({ modeLabel: 'dark' });
    expect(screen.getByText('dark')).toBeInTheDocument();
    unmount();
    renderNode();
    expect(screen.queryByText('dark')).not.toBeInTheDocument();
  });

  it('marks unsaved edits', () => {
    renderNode({ isDirty: true });
    expect(screen.getByLabelText('unsaved')).toBeInTheDocument();
  });
});

describe('compositeHeight', () => {
  it('grows by one row per parameter', () => {
    const five = compositeHeight({ parts: SHADOW_PARTS, expanded: true });
    const four = compositeHeight({ parts: SHADOW_PARTS.slice(0, 4), expanded: true });
    expect(five - four).toBe(31);
  });

  it('accounts for the mode heading', () => {
    const withLabel = compositeHeight({ parts: SHADOW_PARTS, expanded: true, modeLabel: 'dark' });
    const without   = compositeHeight({ parts: SHADOW_PARTS, expanded: true });
    expect(withLabel - without).toBe(22);
  });

  it('collapses to the header alone', () => {
    expect(compositeHeight({ parts: SHADOW_PARTS, expanded: false })).toBe(52);
    expect(compositeHeight({ parts: [], expanded: true })).toBe(52);
  });
  // ── Editing (VAR-160) ────────────────────────────────────────────────────

  it('edits a parameter in place and reports it as CSS', async () => {
    const onPartChange = vi.fn();
    renderNode({ onPartChange });
    await userEvent.click(screen.getByLabelText('Edit x-offset'));
    const input = screen.getByLabelText('x-offset value');
    await userEvent.clear(input);
    await userEvent.type(input, '4px{Enter}');
    expect(onPartChange).toHaveBeenCalledWith('offsetX', '4px');
  });

  it('edits a bound parameter as the var() behind it', async () => {
    renderNode({ onPartChange: vi.fn() });
    await userEvent.click(screen.getByLabelText('Edit blur-radius'));
    expect(screen.getByLabelText('blur-radius value')).toHaveValue('var(--shadow-blur-md)');
  });

  it('does not report an unchanged value, and Escape cancels', async () => {
    const onPartChange = vi.fn();
    renderNode({ onPartChange });
    await userEvent.click(screen.getByLabelText('Edit y-offset'));
    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByLabelText('Edit y-offset'));
    await userEvent.type(screen.getByLabelText('y-offset value'), '9{Escape}');
    expect(onPartChange).not.toHaveBeenCalled();
  });

  it('is read-only without a handler', () => {
    renderNode();
    expect(screen.queryByLabelText('Edit x-offset')).not.toBeInTheDocument();
  });

  it('is read-only while editing is locked', () => {
    renderNode({ onPartChange: vi.fn(), editingLocked: true });
    expect(screen.queryByLabelText('Edit x-offset')).not.toBeInTheDocument();
  });

  describe('a CSS function (VAR-219)', () => {
    const FN_PARTS: CompositeNodeData['parts'] = [
      { role: 'arg0', label: 'operand 1', ref: '--gap' },
      { role: 'op0',  label: 'operator',  value: '*', literal: true },
      { role: 'arg1', label: 'operand 2', value: '2' },
    ];

    it('has a connector on every argument and none on a calc operator', () => {
      const { container } = renderNode({ dtcgType: 'cssFunction', parts: FN_PARTS });
      const handles = [...container.querySelectorAll('[data-handleid]')].map(h => h.getAttribute('data-handleid'));
      expect(handles).toContain(partTargetId('arg0'));
      expect(handles).toContain(partTargetId('arg1'));
      expect(handles).not.toContain(partTargetId('op0'));
      expect(handles).not.toContain(partSourceId('op0'));
    });

    it('is marked as a function, not a shadow', () => {
      renderNode({ dtcgType: 'cssFunction', parts: FN_PARTS });
      expect(screen.getByLabelText('CSS function')).toBeInTheDocument();
      expect(screen.queryByLabelText('Shadow')).not.toBeInTheDocument();
    });
  });

  // Composites are free for everyone (VAR-227): no lock, and every parameter can be edited.
  it('has no Premium lock, and its parameters are editable', () => {
    renderNode({ onPartChange: vi.fn() });
    expect(screen.queryByLabelText(/Premium feature/)).not.toBeInTheDocument();
    expect(screen.getAllByLabelText(/^Edit /).length).toBeGreaterThan(0);
  });
});

describe('CompositeNode — colour modifier', () => {
  const MODIFIER_PARTS: CompositeNodeData['parts'] = [
    { role: 'from', label: 'colour', ref: '--brand' },
    { role: 'r', label: 'red', value: 'r' },
    { role: 'g', label: 'green', value: 'g' },
    { role: 'b', label: 'blue', value: 'b' },
    { role: 'alpha', label: 'alpha', value: '50%' },
  ];

  it('shows the colour it starts from and the one it gives, split across its swatch', () => {
    renderNode({ name: '--brand-faint', dtcgType: 'colorModifier', parts: MODIFIER_PARTS, modifierSwatch: { before: '#3B82F6', after: '#3B82F680' } });
    expect(screen.getByTitle('#3B82F6 becomes #3B82F680')).toBeInTheDocument();
  });

  it('gives the colour and every channel a connector of its own', () => {
    const { container } = renderNode({ name: '--brand-faint', dtcgType: 'colorModifier', parts: MODIFIER_PARTS });
    for (const p of MODIFIER_PARTS) {
      expect(container.querySelector(`[data-handleid="${partTargetId(p.role)}"]`), p.role).not.toBeNull();
    }
  });
});
