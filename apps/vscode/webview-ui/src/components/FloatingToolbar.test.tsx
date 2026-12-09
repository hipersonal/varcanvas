import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { FloatingToolbar } from './FloatingToolbar';

describe('FloatingToolbar', () => {
  it('keeps the id of the header filter toolbar it replaces', () => {
    const { container } = render(<FloatingToolbar />);
    expect(container.querySelector('#ta-header-filter-toolbar')).not.toBeNull();
  });

  it('is a labelled toolbar', () => {
    render(<FloatingToolbar />);
    expect(screen.getByRole('toolbar', { name: 'Canvas filters' })).toBeInTheDocument();
  });

  it('keeps the ids of the chain buttons', () => {
    const { container } = render(<FloatingToolbar />);
    expect(container.querySelector('#ta-filter-highlight-dep')).not.toBeNull();
    expect(container.querySelector('#ta-filter-hideghosts')).not.toBeNull();
  });

  it('no longer carries the hide-tokens-not-on-selected-files toggle (it lives in the sidebar)', () => {
    const { container } = render(<FloatingToolbar />);
    expect(container.querySelector('#ta-sidebar-toggle-active-file')).toBeNull();
  });

  it('lists Hide ghosts right after Highlight Token Chain', () => {
    const { container } = render(<FloatingToolbar />);
    const highlight = container.querySelector('#ta-filter-highlight-dep')!;
    expect(highlight.nextElementSibling?.id).toBe('ta-filter-hideghosts');
  });

  it('shows both toggles off by default', () => {
    render(<FloatingToolbar />);
    expect(screen.getByRole('button', { name: 'Highlight Token Chain', pressed: false })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide ghosts', pressed: false })).toBeInTheDocument();
  });

  it('shows a toggle as pressed when its filter is on', () => {
    render(<FloatingToolbar highlightDeps hideGhosts />);
    expect(screen.getByRole('button', { name: 'Highlight Token Chain', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide ghosts', pressed: true })).toBeInTheDocument();
  });

  it('swaps the chain icon for a lock while the isolation is locked (VAR-200)', () => {
    const { container, rerender } = render(<FloatingToolbar highlightDeps />);
    const icon = () => container.querySelector('#ta-filter-highlight-dep svg')!;
    expect(icon().classList.contains('lucide-workflow')).toBe(true);
    rerender(<FloatingToolbar highlightDeps isolationLocked />);
    expect(icon().classList.contains('lucide-lock')).toBe(true);
    rerender(<FloatingToolbar highlightDeps />);
    expect(icon().classList.contains('lucide-workflow')).toBe(true);
  });

  describe('Hide ghosts depends on Highlight Token Chain', () => {
    it('is disabled while the chain highlight is off', () => {
      render(<FloatingToolbar highlightDeps={false} />);
      expect(screen.getByRole('button', { name: 'Hide ghosts' })).toBeDisabled();
    });

    it('is enabled once the chain highlight is on', () => {
      render(<FloatingToolbar highlightDeps />);
      expect(screen.getByRole('button', { name: 'Hide ghosts' })).toBeEnabled();
    });

    it('reads as off when the chain highlight is off, even if the flag is still set', () => {
      render(<FloatingToolbar highlightDeps={false} hideGhosts />);
      expect(screen.getByRole('button', { name: 'Hide ghosts', pressed: false })).toBeInTheDocument();
    });

    it('cannot be toggled while disabled', async () => {
      const onHideGhosts = vi.fn();
      render(<FloatingToolbar highlightDeps={false} onHideGhostsChange={onHideGhosts} />);
      await userEvent.click(screen.getByRole('button', { name: 'Hide ghosts' }));
      expect(onHideGhosts).not.toHaveBeenCalled();
    });
  });

  it('has a keyboard-focusable grip to move the toolbar', () => {
    render(<FloatingToolbar />);
    const grip = screen.getByRole('button', { name: 'Move toolbar' });
    expect(grip).toHaveAttribute('tabindex', '0');
  });

  it('starts centred at the bottom, before it has been moved', () => {
    const { container } = render(<FloatingToolbar gap={20} />);
    const bar = container.querySelector('#ta-header-filter-toolbar') as HTMLElement;
    expect(bar.style.left).toBe('50%');
    expect(bar.style.bottom).toBe('20px');
  });

  it('includes the layout switch, disabled by default and showing columns', () => {
    const { container } = render(<FloatingToolbar />);
    expect(container.querySelector('#ta-switch-column-free')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Column layout' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Free-form layout' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Column layout', pressed: true })).toBeInTheDocument();
  });

  it('can enable the layout switch', async () => {
    const onChange = vi.fn();
    render(<FloatingToolbar layoutSwitchDisabled={false} onLayoutModeChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Free-form layout' }));
    expect(onChange).toHaveBeenCalledWith('free');
  });

  it('reports the flipped value when a toggle is clicked', async () => {
    const onHighlight = vi.fn();
    const onHideGhosts = vi.fn();
    render(
      <FloatingToolbar
        highlightDeps onHighlightDepsChange={onHighlight}
        hideGhosts={false} onHideGhostsChange={onHideGhosts}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Highlight Token Chain' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hide ghosts' }));
    expect(onHighlight).toHaveBeenCalledWith(false);
    expect(onHideGhosts).toHaveBeenCalledWith(true);
  });
});

describe('FloatingToolbar — @import chains (VAR-172)', () => {
  it('is disabled while there is no import between the files grouped on the canvas', () => {
    render(<FloatingToolbar onImportChainsChange={() => {}} />);
    const button = screen.getByRole('button', { name: 'Show @import chains' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('toggles the chains when there are some to show', () => {
    const onImportChainsChange = vi.fn();
    const { rerender } = render(<FloatingToolbar importChainsAvailable onImportChainsChange={onImportChainsChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show @import chains' }));
    expect(onImportChainsChange).toHaveBeenCalledWith(true);
    rerender(<FloatingToolbar importChainsAvailable importChains onImportChainsChange={onImportChainsChange} />);
    expect(screen.getByRole('button', { name: 'Show @import chains' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('sits in its own group: a separator on each side, after the other canvas toggles and before the layout switch', () => {
    render(<FloatingToolbar onImportChainsChange={() => {}} />);
    const ids = [...document.querySelectorAll('#ta-header-filter-toolbar button, #ta-header-filter-toolbar [role=separator]')]
      .map(el => el.id || el.getAttribute('role'));
    const chains = ids.indexOf('ta-filter-import-chains');
    expect(ids[chains - 1]).toBe('separator');
    expect(ids[chains + 1]).toBe('separator');
    expect(ids.indexOf('ta-filter-hideghosts')).toBeLessThan(chains - 1);
  });

  it('is left out, with its separator, by a host that has no imports (the Figma plugin)', () => {
    render(<FloatingToolbar />);
    expect(screen.queryByRole('button', { name: 'Show @import chains' })).toBeNull();
    const ids = [...document.querySelectorAll('#ta-header-filter-toolbar button, #ta-header-filter-toolbar [role=separator]')]
      .map(el => el.id || el.getAttribute('role'));
    expect(ids.slice(0, 3)).toEqual(['ta-filter-highlight-dep', 'ta-filter-hideghosts', 'separator']);
    expect(ids.filter(id => id === 'separator')).toHaveLength(1);
  });
});

describe('FloatingToolbar — clear all pins', () => {
  it('sits right after Hide ghosts, disabled while nothing is pinned', () => {
    render(<FloatingToolbar onClearPins={() => {}} pinCount={0} />);
    const btn = screen.getByRole('button', { name: 'Clear all pins' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Hide ghosts' }).nextElementSibling).toBe(btn);
  });

  it('reports its click once something is pinned', async () => {
    const onClearPins = vi.fn();
    render(<FloatingToolbar onClearPins={onClearPins} pinCount={2} />);
    await userEvent.click(screen.getByRole('button', { name: 'Clear all pins' }));
    expect(onClearPins).toHaveBeenCalledTimes(1);
  });

  it('is left out by a host with no pins (the Figma plugin)', () => {
    render(<FloatingToolbar />);
    expect(screen.queryByRole('button', { name: 'Clear all pins' })).toBeNull();
  });
});
