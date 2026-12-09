import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { LargeButton } from './LargeButton';

describe('LargeButton', () => {
  it('renders badge, title and description', () => {
    render(
      <LargeButton badge="CSS" title="Native / Vanilla CSS" description="Straight CSS token set." />
    );
    expect(screen.getByText('CSS')).toBeInTheDocument();
    expect(screen.getByText('Native / Vanilla CSS')).toBeInTheDocument();
    expect(screen.getByText('Straight CSS token set.')).toBeInTheDocument();
  });

  it('renders an icon when provided', () => {
    render(
      <LargeButton badge="CSS" title="Title" description="Description" icon={<svg data-testid="icon" />} />
    );
    expect(screen.getByTestId('icon')).toBeInTheDocument();
  });

  it('is disabled when disabled=true', () => {
    render(<LargeButton badge="xCSS" title="SASS / SCSS / LESS" description="Not supported yet." disabled />);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('does not call onClick when disabled', async () => {
    const handler = vi.fn();
    render(
      <LargeButton badge="xCSS" title="Title" description="Description" disabled onClick={handler} />
    );
    await userEvent.click(screen.getByRole('button'));
    expect(handler).not.toHaveBeenCalled();
  });

  it('calls onClick when enabled', async () => {
    const handler = vi.fn();
    render(<LargeButton badge="CSS" title="Title" description="Description" onClick={handler} />);
    await userEvent.click(screen.getByRole('button'));
    expect(handler).toHaveBeenCalledOnce();
  });
});
