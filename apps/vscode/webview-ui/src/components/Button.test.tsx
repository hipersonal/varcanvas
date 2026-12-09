import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('renders label', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('applies primary class', () => {
    render(<Button variant="primary">Save</Button>);
    expect(screen.getByRole('button')).toHaveClass('btn--primary');
  });

  it('applies secondary class by default', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button')).toHaveClass('btn--secondary');
  });

  it('applies link class', () => {
    render(<Button variant="link">Save</Button>);
    expect(screen.getByRole('button')).toHaveClass('btn--link');
  });

  it('is disabled when disabled=true', () => {
    render(<Button disabled>Save</Button>);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('does not call onClick when disabled', async () => {
    const handler = vi.fn();
    render(<Button disabled onClick={handler}>Save</Button>);
    await userEvent.click(screen.getByRole('button'));
    expect(handler).not.toHaveBeenCalled();
  });

  it('calls onClick when enabled', async () => {
    const handler = vi.fn();
    render(<Button onClick={handler}>Save</Button>);
    await userEvent.click(screen.getByRole('button'));
    expect(handler).toHaveBeenCalledOnce();
  });

  it('wraps a leading icon in an icon slot', () => {
    render(<Button leadingIcon={<svg data-testid="lead" />}>Save</Button>);
    const icon = screen.getByTestId('lead').parentElement;
    expect(icon).toHaveClass('btn__icon');
  });

  it('wraps a trailing icon in an icon slot', () => {
    render(<Button trailingIcon={<svg data-testid="trail" />}>Save</Button>);
    const icon = screen.getByTestId('trail').parentElement;
    expect(icon).toHaveClass('btn__icon');
  });

  it('renders no icon slot when no icons are passed', () => {
    const { container } = render(<Button>Save</Button>);
    expect(container.querySelector('.btn__icon')).toBeNull();
  });

  it('renders an icon-only button with an accessible name from title', () => {
    render(<Button title="Add token" leadingIcon={<svg />} />);
    expect(screen.getByRole('button', { name: 'Add token' })).toBeInTheDocument();
  });

  it('gives an icon-only button an accessible name from ariaLabel', () => {
    render(<Button ariaLabel="Highlight Token Chain" leadingIcon={<svg />} />);
    expect(screen.getByRole('button', { name: 'Highlight Token Chain' })).toBeInTheDocument();
  });

  it('marks an icon-only button so it renders as a square', () => {
    render(<Button ariaLabel="Add" leadingIcon={<svg />} />);
    expect(screen.getByRole('button')).toHaveClass('btn--icon-only');
  });

  it('does not mark a button that has a label as icon-only', () => {
    render(<Button leadingIcon={<svg />}>Add</Button>);
    expect(screen.getByRole('button')).not.toHaveClass('btn--icon-only');
  });

  it('forwards id', () => {
    render(<Button id="my-btn">Save</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('id', 'my-btn');
  });

  describe('pressed (toggle) state', () => {
    it('is not a toggle when pressed is left undefined', () => {
      render(<Button>Save</Button>);
      expect(screen.getByRole('button')).not.toHaveAttribute('aria-pressed');
    });

    it('exposes aria-pressed="true" when pressed', () => {
      render(<Button pressed>Save</Button>);
      expect(screen.getByRole('button', { pressed: true })).toBeInTheDocument();
    });

    it('exposes aria-pressed="false" when a toggle is off', () => {
      render(<Button pressed={false}>Save</Button>);
      expect(screen.getByRole('button', { pressed: false })).toBeInTheDocument();
    });
  });
});
