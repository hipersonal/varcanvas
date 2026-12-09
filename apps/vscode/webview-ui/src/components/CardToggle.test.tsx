import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CardToggle } from './CardToggle';

describe('CardToggle', () => {
  it('renders nothing for a card with nothing to fold', () => {
    const { container } = render(<CardToggle expandable={false} expanded={false} onToggle={() => {}} subject="parameters" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is expandable unless told otherwise', () => {
    render(<CardToggle expanded={false} onToggle={() => {}} subject="members" />);
    expect(screen.getByRole('button', { name: 'Expand members' })).toBeInTheDocument();
  });

  it('names the action by state and says which state it is in', () => {
    const { rerender } = render(<CardToggle expanded={false} onToggle={() => {}} subject="parameters" />);
    expect(screen.getByRole('button', { name: 'Expand parameters' })).toHaveAttribute('aria-expanded', 'false');
    rerender(<CardToggle expanded onToggle={() => {}} subject="parameters" />);
    expect(screen.getByRole('button', { name: 'Collapse parameters' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('toggles without the click reaching the card underneath', () => {
    const onToggle = vi.fn();
    const onCard   = vi.fn();
    render(<div onClick={onCard}><CardToggle expanded={false} onToggle={onToggle} subject="members" /></div>);
    fireEvent.click(screen.getByRole('button'));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onCard).not.toHaveBeenCalled();
  });
});
