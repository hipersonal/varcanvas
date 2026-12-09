// A token being created: its name, then its value, on its own card — and nothing
// written until both are in.
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { VarCanvasNode, type TokenNodeData } from './VarCanvasNode';

function draftCard(data: Partial<TokenNodeData> = {}) {
  const node = {
    id: 'draft', type: 'tokenNode', position: { x: 0, y: 0 },
    data: { name: '', rawValue: '#cccccc', refs: [], file: '', level: 1, isDraft: true, ...data } as TokenNodeData,
  };
  const ui = (d: Partial<TokenNodeData>) => (
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={[{ ...node, data: { ...node.data, ...d } }]} edges={[]} nodeTypes={{ tokenNode: VarCanvasNode }} />
      </div>
    </ReactFlowProvider>
  );
  const view = render(ui({}));
  return { ...view, update: (d: Partial<TokenNodeData>) => view.rerender(ui(d)) };
}

describe('a token being created', () => {
  it('opens its name for typing, empty, with nothing to connect to yet', () => {
    const { container } = draftCard({ autoFocusName: true });
    expect(screen.getByPlaceholderText('token-name')).toHaveValue('');
    expect(container.querySelectorAll('.react-flow__handle')).toHaveLength(0);
  });

  it('hands the name on when Enter is pressed', () => {
    const onFieldChange = vi.fn();
    draftCard({ autoFocusName: true, onFieldChange });
    const field = screen.getByPlaceholderText('token-name');
    fireEvent.change(field, { target: { value: 'brand-primary' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onFieldChange).toHaveBeenCalledWith('name', '--brand-primary');
  });

  it('does not accept an empty name', () => {
    const onFieldChange = vi.fn();
    draftCard({ autoFocusName: true, onFieldChange });
    fireEvent.keyDown(screen.getByPlaceholderText('token-name'), { key: 'Enter' });
    expect(onFieldChange).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('token-name')).toBeInTheDocument();
  });

  it('moves on to the value once the name is in, and Enter accepts the value as shown', () => {
    const onFieldChange = vi.fn();
    const { update } = draftCard({ autoFocusName: true, onFieldChange });
    update({ name: '--brand-primary', autoFocusName: false, autoFocusValue: true, onFieldChange });
    const field = screen.getByDisplayValue('#cccccc');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onFieldChange).toHaveBeenCalledWith('value', '#cccccc');
  });

  it('takes a typed value in place of the one offered', () => {
    const onFieldChange = vi.fn();
    draftCard({ name: '--brand-primary', autoFocusValue: true, onFieldChange });
    const field = screen.getByDisplayValue('#cccccc');
    fireEvent.change(field, { target: { value: '#0a1d4d' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onFieldChange).toHaveBeenCalledWith('value', '#0a1d4d');
  });

  it('is dropped on Escape, and when a field is left with nothing entered', () => {
    const onCancelDraft = vi.fn();
    draftCard({ autoFocusName: true, onCancelDraft });
    const field = screen.getByPlaceholderText('token-name');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onCancelDraft).toHaveBeenCalledTimes(1);
  });

  it('is dropped when the name field is left empty', () => {
    const onCancelDraft = vi.fn();
    draftCard({ autoFocusName: true, onCancelDraft });
    fireEvent.blur(screen.getByPlaceholderText('token-name'));
    expect(onCancelDraft).toHaveBeenCalledTimes(1);
  });

  it('is dropped when the value is left as it was offered, since it was never entered', () => {
    const onCancelDraft = vi.fn();
    const onFieldChange = vi.fn();
    draftCard({ name: '--brand-primary', autoFocusValue: true, onCancelDraft, onFieldChange });
    fireEvent.blur(screen.getByDisplayValue('#cccccc'));
    expect(onCancelDraft).toHaveBeenCalledTimes(1);
    expect(onFieldChange).not.toHaveBeenCalled();
  });
});

describe('the file a token being created is saved in', () => {
  const files = ['tokens/primitives.css', 'tokens/semantic.css', 'tokens/component.css'];
  const fileCard = (data: Partial<TokenNodeData> = {}) => {
    const onCommit = vi.fn();
    const onCancelDraft = vi.fn();
    draftCard({
      name: '--brand-primary', autoFocusValue: false, onCancelDraft,
      fileField: { value: 'tokens/semantic.css', files, onCommit }, ...data,
    });
    return { onCommit, onCancelDraft, field: screen.getByLabelText('File to save the token in') };
  };

  it('opens a third field under the value, with the file offered already in it', () => {
    const { field } = fileCard();
    expect(field).toHaveValue('tokens/semantic.css');
    expect(screen.getByText('#cccccc')).toBeInTheDocument();
  });

  it('starts from the file offered even though the card was open before the field was', () => {
    const { update } = draftCard({ name: '--brand-primary' });
    update({ name: '--brand-primary', fileField: { value: 'tokens/component.css', files, onCommit: vi.fn() } });
    expect(screen.getByLabelText('File to save the token in')).toHaveValue('tokens/component.css');
  });

  it('takes the file offered when Enter is pressed', () => {
    const { field, onCommit } = fileCard();
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith('tokens/semantic.css');
  });

  it('lists the other files of the File Manager, and takes the one chosen', () => {
    const { field, onCommit } = fileCard();
    fireEvent.change(field, { target: { value: 'comp' } });
    expect(screen.getByRole('option')).toHaveTextContent('tokens/component.css');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith('tokens/component.css');
  });

  it('browses the other files with the down arrow when the offered one is not wanted', () => {
    const { field, onCommit } = fileCard();
    expect(screen.queryByRole('option')).toBeNull();
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')).toHaveLength(2);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith('tokens/primitives.css');
  });

  it('drops the draft when the field is left, or on Escape', () => {
    const { field, onCancelDraft } = fileCard();
    fireEvent.blur(field);
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onCancelDraft).toHaveBeenCalledTimes(2);
  });
});

describe('a card for one of a token\'s variants', () => {
  const card = (data: Partial<TokenNodeData>) => {
    const node = {
      id: 'v', type: 'tokenNode', position: { x: 0, y: 0 },
      data: { name: '--surface', rawValue: '#111', refs: [], file: 'dark.css', level: 1, ...data } as TokenNodeData,
    };
    return render(
      <ReactFlowProvider>
        <div style={{ width: 800, height: 600 }}>
          <ReactFlow nodes={[node]} edges={[]} nodeTypes={{ tokenNode: VarCanvasNode }} />
        </div>
      </ReactFlowProvider>,
    );
  };

  it('says which variant it shows, beside the name', () => {
    card({ variantChips: ['Dark'], isVariant: true });
    const chip = screen.getByText('Dark');
    expect(chip).toHaveClass('chip');
    expect(chip.querySelector('button')).toBeNull();
    expect(chip.parentElement).toContainElement(screen.getByText('surface'));
  });

  it('shows a chip for the mode and one for a breakpoint', () => {
    card({ variantChips: ['Dark', '≥ 768px'] });
    expect(screen.getByText('Dark')).toBeInTheDocument();
    expect(screen.getByText('≥ 768px')).toBeInTheDocument();
  });

  it('has no chip when the canvas is not showing variants', () => {
    const { container } = card({});
    expect(container.querySelector('.chip')).toBeNull();
  });

  it('opens its value for editing like any card, and reports it through the same handler', () => {
    const onFieldChange = vi.fn();
    card({ variantChips: ['Dark'], isVariant: true, onFieldChange });
    fireEvent.click(screen.getByText('#111'));
    const field = screen.getByDisplayValue('#111');
    fireEvent.change(field, { target: { value: '#222' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onFieldChange).toHaveBeenCalledWith('value', '#222');
  });

  it('can take focus, so it can be reached and selected', () => {
    const { container } = card({ variantChips: ['Dark'], isVariant: true });
    expect(container.querySelector('.bg-card')).toHaveAttribute('tabindex', '0');
  });
});
