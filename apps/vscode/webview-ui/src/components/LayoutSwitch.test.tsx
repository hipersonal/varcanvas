import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { LayoutSwitch } from './LayoutSwitch';

describe('LayoutSwitch', () => {
  it('is a labelled group with a column and a free-form option', () => {
    render(<LayoutSwitch value="column" />);
    expect(screen.getByRole('group', { name: 'Canvas layout' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Column layout' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Free-form layout' })).toBeInTheDocument();
  });

  it('marks only the selected option as pressed', () => {
    render(<LayoutSwitch value="free" />);
    expect(screen.getByRole('button', { name: 'Free-form layout', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Column layout', pressed: false })).toBeInTheDocument();
  });

  it('exposes the value so the knob can sit under the selected option', () => {
    render(<LayoutSwitch value="free" />);
    expect(screen.getByRole('group')).toHaveAttribute('data-value', 'free');
  });

  it('reports the chosen mode when clicked', async () => {
    const onChange = vi.fn();
    render(<LayoutSwitch value="column" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Free-form layout' }));
    expect(onChange).toHaveBeenCalledWith('free');
  });

  it('does nothing when disabled', async () => {
    const onChange = vi.fn();
    render(<LayoutSwitch value="column" onChange={onChange} disabled />);
    expect(screen.getByRole('button', { name: 'Free-form layout' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Free-form layout' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('group')).toHaveClass('layout-switch--disabled');
  });

  it('puts the tooltip on the whole switch', () => {
    render(<LayoutSwitch value="column" disabled title="Not available yet" />);
    expect(screen.getByRole('group')).toHaveAttribute('title', 'Not available yet');
  });
});
