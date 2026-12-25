import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Header } from './Header';

const header = (props: Partial<React.ComponentProps<typeof Header>> = {}) => render(
  <Header searchQuery="" onSearchChange={() => {}} themeMode="light" onThemeModeChange={() => {}} {...props} />,
);

describe('Header — reload', () => {
  it('has a button next to Project setup that reloads the view', () => {
    const onReloadClick = vi.fn();
    header({ onReloadClick, onSetupClick: () => {} });
    const reload = screen.getByTitle('Reload view');
    expect(screen.getByTitle('Project setup').nextElementSibling).toBe(reload);
    fireEvent.click(reload);
    expect(onReloadClick).toHaveBeenCalledTimes(1);
  });
});

describe('Header — buttons a host has no use for', () => {
  it('draws Project setup, Reload, Add token and Preferences only when they have something to do', () => {
    header();
    for (const title of ['Project setup', 'Reload view', 'Add token', 'Preferences']) { expect(screen.queryByTitle(title)).toBeNull(); }
    expect(screen.getByTitle('Help')).toBeInTheDocument();
  });

  it('Add token and Help report their click', () => {
    const onAddClick = vi.fn();
    const onHelpClick = vi.fn();
    header({ onAddClick, onHelpClick });
    fireEvent.click(screen.getByTitle('Add token'));
    fireEvent.click(screen.getByTitle('Help'));
    expect(onAddClick).toHaveBeenCalledTimes(1);
    expect(onHelpClick).toHaveBeenCalledTimes(1);
  });
});

describe('Header — clear keywords', () => {
  it('draws the clear button beside the field only when there are chips, and reports its click', () => {
    const onClearChips = vi.fn();
    const { rerender } = header({ onClearChips });
    expect(screen.queryByTitle('Clear all keywords')).toBeNull();
    rerender(<Header searchQuery="" onSearchChange={() => {}} searchChips={['a', 'b']} onClearChips={onClearChips} themeMode="light" onThemeModeChange={() => {}} />);
    fireEvent.click(screen.getByTitle('Clear all keywords'));
    expect(onClearChips).toHaveBeenCalledTimes(1);
  });
});
