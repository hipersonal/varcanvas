import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CategoryFilter } from './CategoryFilter';

describe('CategoryFilter', () => {
  it('shows its label and reports a click', async () => {
    const onClick = vi.fn();
    render(<CategoryFilter label="Numerical" onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Numerical' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('marks the active row as pressed', () => {
    render(<CategoryFilter label="Color" active />);
    expect(screen.getByRole('button', { name: 'Color' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('draws an elbow only on a child row', () => {
    const { container, rerender } = render(<CategoryFilter label="Spacing" child />);
    expect(container.querySelector('.category-filter__elbow')).not.toBeNull();
    rerender(<CategoryFilter label="Numerical" />);
    expect(container.querySelector('.category-filter__elbow')).toBeNull();
  });

  it('does nothing when disabled, but is still listed', async () => {
    const onClick = vi.fn();
    render(<CategoryFilter label="Boolean" disabled onClick={onClick} />);
    const btn = screen.getByRole('button', { name: 'Boolean' });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });
});
