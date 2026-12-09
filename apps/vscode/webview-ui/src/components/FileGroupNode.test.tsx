import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { FileGroupNode, type FileGroupNodeData } from './FileGroupNode';

const data = (over: Partial<FileGroupNodeData> = {}): FileGroupNodeData => ({
  label: '../tokens/filename01.css', title: 'design/tokens/filename01.css', inColumn: 2, inFile: 4, collapsed: false, ...over,
});

function tree(d: FileGroupNodeData) {
  const nodes = [{ id: 'fg:0:a.css', type: 'fileGroup', position: { x: 0, y: 0 }, data: d, style: { width: 255, height: 200 } }];
  return (
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={nodes} edges={[]} nodeTypes={{ fileGroup: FileGroupNode }} />
      </div>
    </ReactFlowProvider>
  );
}

function setup(over: Partial<FileGroupNodeData> = {}) {
  const view = render(tree(data(over)));
  return { ...view, again: (next: Partial<FileGroupNodeData>) => view.rerender(tree(data(next))) };
}

// React Flow keeps a node `visibility: hidden` until it has measured it, which jsdom cannot, and
// a hidden element has no accessible name: so the controls are found by their label or text.
const byRole = (role: 'button' | 'img', name: string | RegExp) =>
  (role === 'img' || /^(Collapse|Expand) /.test(String(name)) ? screen.getByLabelText(name) : screen.getByText(name));
const queryByRole = (_role: 'button' | 'img', name: string | RegExp) => screen.queryByLabelText(name);

describe('FileGroupNode', () => {
  it('shows the file, and how many of its tokens are in this column over how many it holds', () => {
    setup();
    expect(byRole('button', '../tokens/filename01.css')).toHaveAttribute('title', 'design/tokens/filename01.css');
    const counter = screen.getByLabelText("2 of this file's 4 tokens are in this column");
    expect(counter).toHaveTextContent('(2/4)');
    expect(counter.querySelector('strong')).toHaveTextContent('2');
  });

  it('says "is" for a file of one token', () => {
    setup({ inColumn: 1, inFile: 1 });
    expect(screen.getByLabelText("1 of this file's 1 token is in this column")).toBeInTheDocument();
  });

  it('has the chevron as the control that folds it, named for what it does and for the file', () => {
    const onToggle = vi.fn();
    setup({ onToggle });
    const chevron = byRole('button', 'Collapse ../tokens/filename01.css');
    expect(chevron).toHaveAttribute('aria-expanded', 'true');
    return userEvent.click(chevron).then(() => expect(onToggle).toHaveBeenCalledWith(false));
  });

  it('folds or unfolds every group of the column when Ctrl or ⌘ is held', async () => {
    const onToggle = vi.fn();
    setup({ onToggle, collapsed: true });
    const chevron = byRole('button', 'Expand ../tokens/filename01.css');
    expect(chevron).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(chevron, { ctrlKey: true });
    expect(onToggle).toHaveBeenLastCalledWith(true);
    fireEvent.click(chevron, { metaKey: true });
    expect(onToggle).toHaveBeenLastCalledWith(true);
    fireEvent.click(chevron);
    expect(onToggle).toHaveBeenLastCalledWith(false);
  });

  it('cycles how the path is shown from the label', async () => {
    const onCyclePath = vi.fn();
    setup({ onCyclePath });
    await userEvent.click(byRole('button', '../tokens/filename01.css'));
    expect(onCyclePath).toHaveBeenCalledOnce();
  });

  it('is a panel when open and a card when folded, the folded one with the mark for many', () => {
    const { container, again } = setup();
    expect(container.querySelector('.file-group--expanded')).not.toBeNull();
    expect(container.querySelector('.file-group__stack')).toBeNull();
    again({ collapsed: true });
    expect(container.querySelector('.file-group--collapsed')).not.toBeNull();
    expect(container.querySelector('.file-group__stack')).not.toBeNull();
  });

  it('takes the hover tint when the pointer is over the group or its cards', () => {
    const { container } = setup({ hovered: true });
    expect(container.querySelector('.file-group--hovered')).not.toBeNull();
  });

  it('takes the @import line colour on its outline while a line is drawn to it, and not otherwise (VAR-172)', () => {
    const { container, again } = setup();
    expect(container.querySelector('.file-group--chained')).toBeNull();
    again({ chained: true });
    expect(container.querySelector('.file-group--chained')).not.toBeNull();
    again({ chained: true, collapsed: true });
    expect(container.querySelector('.file-group--collapsed.file-group--chained')).not.toBeNull();
  });

  it('names the group of sets that span files in italics, with no file total', () => {
    setup({ multiple: true, label: '', title: '', inFile: undefined, inColumn: 7 });
    const name = byRole('button', 'multiple files');
    expect(name).toHaveClass('file-group__path--multiple');
    expect(screen.getByLabelText('7 tokens')).toHaveTextContent('(7)');
  });

  it('marks an @import conflict when there is one, and only then', () => {
    const { again } = setup();
    expect(queryByRole('img', /@import/)).toBeNull();
    again({ conflict: true });
    expect(byRole('img', /@import/)).toBeInTheDocument();
  });
});
