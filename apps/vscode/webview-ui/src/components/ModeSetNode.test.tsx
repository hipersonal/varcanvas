import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { ModeSetNode, type ModeSetNodeData } from './ModeSetNode';
import { SetMemberRow } from './SetMemberRow';
import type { ModeSetMember, TokenEntry } from '../types';

const row = (rawValue: string, theme?: string): TokenEntry => ({
  name: '--surface', rawValue, refs: [], file: 'a.css', level: 1, type: 'color', ...(theme ? { theme } : {}),
} as TokenEntry);

const member = (label: string, rawValue: string, disabled = false): ModeSetMember => ({
  key: `${label.toLowerCase()}|`, handleId: `--surface@${label.toLowerCase()}|`, labels: label.split(' '), disabled,
  token: row(rawValue, label === 'Dark' ? 'dark' : undefined),
});

function renderSet(data: Partial<ModeSetNodeData> = {}, members = [member('Light', '#ffffff'), member('Dark', '#111111')]) {
  const nodes = [{
    id: '--surface', type: 'modeSet', position: { x: 0, y: 0 },
    data: {
      ...row('#ffffff'),
      modeSet: { members, ownHandleId: members[0].handleId },
      memberColors: ['#ffffff', '#111111'],
      expanded: true,
      onToggle: () => {},
      ...data,
    } as ModeSetNodeData,
  }];
  return render(
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={nodes} edges={[]} nodeTypes={{ modeSet: ModeSetNode }} />
      </div>
    </ReactFlowProvider>,
  );
}

describe('ModeSetNode', () => {
  it('reads as a set of its variants: the name, the count, and a member row per variant', () => {
    const { container } = renderSet();
    expect(screen.getByText('surface')).toBeInTheDocument();
    expect(screen.getByText('2 variants')).toBeInTheDocument();
    expect([...container.querySelectorAll('.set-member .chip')].map(c => c.textContent)).toEqual(['Light', 'Dark']);
  });

  it('folded, shows one strip segment per mode and no rows', () => {
    const { container } = renderSet({ expanded: false });
    expect(container.querySelectorAll('.set-member')).toHaveLength(0);
    expect(container.querySelectorAll('.mode-set__segment')).toHaveLength(2);
  });

  it('disables the mode the filter leaves out, and puts the shown one in front', () => {
    const { container } = renderSet({}, [member('Light', '#ffffff', true), member('Dark', '#111111')]);
    const [light, dark] = container.querySelectorAll('.set-member');
    expect(light).toHaveClass('set-member--disabled');
    expect(light).toHaveAttribute('aria-disabled', 'true');
    expect(light).toHaveAttribute('title', 'Light is filtered out. Clear the Variants filter to edit it.');
    expect(dark).not.toHaveClass('set-member--disabled');
    const dots = container.querySelectorAll('.mode-set__dot');
    expect(dots[0]).toHaveClass('mode-set__dot--back', 'mode-set__dot--disabled');
    expect(dots[1]).toHaveClass('mode-set__dot--front');
  });

  it('writes a mode\'s value to that mode', () => {
    const onMemberValue = vi.fn();
    const { container } = renderSet({ onMemberValue });
    fireEvent.click(screen.getByText('#111111'));
    const input = container.querySelector('input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '#000000' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onMemberValue).toHaveBeenCalledWith(expect.objectContaining({ labels: ['Dark'] }), '#000000');
  });

  it('shows a member with a breakpoint as one chip per part, and puts the shown one in front wherever it sits', () => {
    const members = [member('Light', '#fff', true), member('Dark', '#111', true), member('Light ≥768px', '#eee', true), member('Dark ≥768px', '#000')];
    const { container } = renderSet({ memberColors: ['#fff', '#111', '#eee', '#000'] }, members);
    expect([...container.querySelectorAll('.set-member')][3].querySelectorAll('.chip')).toHaveLength(2);
    const dots = container.querySelectorAll('.mode-set__dot');
    expect(dots).toHaveLength(2);
    expect(dots[1]).toHaveClass('mode-set__dot--front');
    expect(dots[1]).toHaveStyle({ background: '#000' });
  });

  it('a size has its token card\'s glyph, not colour samples, and rows without swatches', () => {
    const { container } = renderSet({ type: 'spacing', memberColors: [undefined, undefined] }, [member('Default', '8px'), member('≥768px', '12px')]);
    expect(container.querySelectorAll('.mode-set__dot')).toHaveLength(0);
    expect(container.querySelectorAll('.set-member__swatch')).toHaveLength(0);
  });
});

describe('SetMemberRow — disabled', () => {
  it('is read-only: no field opens on its name or value', () => {
    const { container } = render(
      <SetMemberRow label="500" value="#1683ff" color="#1683ff" disabled onCommitLabel={() => {}} onCommitValue={() => {}} />,
    );
    fireEvent.click(screen.getByText('#1683ff'));
    expect(container.querySelector('input')).toBeNull();
    expect(container.querySelector('.set-member__text--label')).toHaveTextContent('500');
  });

  it('takes its look from the set-member tokens, not from values of its own', () => {
    const { container } = render(<SetMemberRow label="500" value="#1683ff" disabled />);
    const rowEl = container.querySelector('.set-member') as HTMLElement;
    // Nothing inline decides the disabled look: it is the class, styled by SetMemberRow.css.
    expect(rowEl.getAttribute('style')).not.toMatch(/opacity|color/);
    expect(rowEl).toHaveClass('set-member--disabled');
  });
});
