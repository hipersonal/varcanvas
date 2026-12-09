import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { AutocompleteInput } from './AutocompleteInput';
import type { Suggestion } from '../utils/valueSuggestions';

const WEIGHTS: Suggestion[] = [
  { insert: 'semi-bold', hint: '600' },
  { insert: 'bold', hint: '700' },
  { insert: 'black', hint: '900' },
];

function Harness({ onCommit = vi.fn(), onCancel = vi.fn(), initial = '' }) {
  const [value, setValue] = useState(initial);
  return (
    <AutocompleteInput
      ariaLabel="weight" value={value} onChange={setValue}
      suggestions={WEIGHTS} onCommit={onCommit} onCancel={onCancel} autoFocus
    />
  );
}

describe('AutocompleteInput', () => {
  it('stays quiet until something is typed', () => {
    render(<Harness />);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('lists matches and shows the best one as ghost text', async () => {
    const { container } = render(<Harness />);
    await userEvent.type(screen.getByLabelText('weight'), 'b');
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['bold700', 'black900']);
    // The typed "b" (kept invisible, for spacing) followed by the completion "old".
    expect(container.querySelector('.ac-ghost__typed')?.textContent).toBe('b');
    expect(container.querySelector('.ac-ghost')?.textContent).toBe('bold');
  });

  it('takes the suggestion on Tab, and moves through the list with the arrows', async () => {
    render(<Harness />);
    const input = screen.getByLabelText('weight');
    await userEvent.type(input, 'b{ArrowDown}{Tab}');
    expect(input).toHaveValue('black');
  });

  it('takes the suggestion and commits on Enter', async () => {
    const onCommit = vi.fn();
    render(<Harness onCommit={onCommit} />);
    await userEvent.type(screen.getByLabelText('weight'), 'sem{Enter}');
    expect(onCommit).toHaveBeenCalledWith('semi-bold');
  });

  it('closes the list on the first Escape and cancels on the second', async () => {
    const onCancel = vi.fn();
    render(<Harness onCancel={onCancel} />);
    const input = screen.getByLabelText('weight');
    await userEvent.type(input, 'b{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalled();
  });

  it('takes a suggestion that is clicked', async () => {
    render(<Harness />);
    const input = screen.getByLabelText('weight');
    await userEvent.type(input, 'b');
    await userEvent.pointer({ keys: '[MouseLeft>]', target: screen.getAllByRole('option')[1] });
    expect(input).toHaveValue('black');
  });
});
