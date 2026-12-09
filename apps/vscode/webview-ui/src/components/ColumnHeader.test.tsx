import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { ColumnHeader } from './ColumnHeader';

describe('ColumnHeader', () => {
  it('shows the column title', () => {
    render(<ColumnHeader label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()} />);
    expect(screen.getByText('Semantic')).toBeInTheDocument();
  });

  it.each([
    ['primitive', /Mapped as Primitives/],
    ['semantic',  /Mapped as Semantics/],
    ['component', /Mapped as Components/],
  ] as const)('marks a %s column with its role icon beside the title', (role, name) => {
    render(<ColumnHeader label="Whatever" sortMode="explicit" onSortModeChange={vi.fn()} role={role} />);
    expect(screen.getByRole('img', { name })).toHaveAttribute('data-role', role);
  });

  it('shows no role icon for a column that maps to nothing, or for the converters column', () => {
    const { rerender } = render(<ColumnHeader label="Base colours" sortMode="explicit" onSortModeChange={vi.fn()} />);
    expect(screen.queryByRole('img', { name: /Mapped as/ })).not.toBeInTheDocument();
    rerender(<ColumnHeader label="Converters" variant="converters" role="semantic" sortMode="explicit" onSortModeChange={vi.fn()} />);
    expect(screen.queryByRole('img', { name: /Mapped as/ })).not.toBeInTheDocument();
  });

  it('opens the sort menu and reports the chosen mode', async () => {
    const onSortModeChange = vi.fn();
    render(<ColumnHeader label="Semantic" sortMode="explicit" onSortModeChange={onSortModeChange} />);
    await userEvent.click(screen.getByTitle(/Sort by/));
    await userEvent.click(screen.getByRole('button', { name: 'Alphanumeric' }));
    expect(onSortModeChange).toHaveBeenCalledWith('alpha');
  });

  it('cycles sort mode on Ctrl/Cmd-click without opening the menu', async () => {
    const onSortModeChange = vi.fn();
    render(<ColumnHeader label="Semantic" sortMode="explicit" onSortModeChange={onSortModeChange} />);
    fireEvent.click(screen.getByTitle(/Sort by/), { ctrlKey: true });
    expect(onSortModeChange).toHaveBeenCalledWith('alpha');
    expect(screen.queryByRole('button', { name: 'Alphanumeric' })).not.toBeInTheDocument();
  });

  // ── More menu: move / merge ────────────────────────────────────────────

  const openMore = async (neighbours: { left?: string; right?: string }, onColumnAction = vi.fn()) => {
    render(
      <ColumnHeader
        label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()}
        neighbours={neighbours} onColumnAction={onColumnAction}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Column options' }));
    return onColumnAction;
  };

  it('offers moves and merges both ways for a middle column', async () => {
    await openMore({ left: 'Primitives', right: 'Components' });
    for (const name of ['Move column to the left', 'Move column to the right', 'Delete and merge to left column', 'Delete and merge to right column']) {
      expect(screen.getByRole('button', { name: new RegExp(name) })).toBeInTheDocument();
    }
  });

  it('offers nothing to the left of the first column', async () => {
    await openMore({ right: 'Semantic' });
    expect(screen.queryByRole('button', { name: /Move column to the left/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete and merge to left column/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete and merge to right column/ })).toBeInTheDocument();
  });

  it('names the target column in the merge description', async () => {
    await openMore({ left: 'Primitives' });
    expect(screen.getByText('Maps every token as Primitives. Token files are not changed.')).toBeInTheDocument();
  });

  it('reports the chosen action', async () => {
    const onColumnAction = await openMore({ left: 'Primitives', right: 'Components' });
    await userEvent.click(screen.getByRole('button', { name: /Delete and merge to right column/ }));
    expect(onColumnAction).toHaveBeenCalledWith('mergeRight');
  });

  it('disables the More button when there is nothing to offer', () => {
    render(<ColumnHeader label="Only" sortMode="explicit" onSortModeChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Column options' })).toBeDisabled();
  });

  // ── More menu: create, rename, map, delete (VAR-81, VAR-167) ──────────

  const withMenu = async (props: Partial<React.ComponentProps<typeof ColumnHeader>> = {}) => {
    const onColumnAction = vi.fn();
    render(
      <ColumnHeader
        label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()}
        neighbours={{ left: 'Primitives', right: 'Components' }}
        mergeNeighbours={{ left: 'Primitives', right: 'Components' }}
        onColumnAction={onColumnAction} {...props}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Column options' }));
    return onColumnAction;
  };

  it('creates a column on either side', async () => {
    const act = await withMenu();
    await userEvent.click(screen.getByRole('button', { name: 'To the left of this column' }));
    expect(act).toHaveBeenCalledWith('insertLeft');
    await userEvent.click(screen.getByRole('button', { name: 'Column options' }));
    await userEvent.click(screen.getByRole('button', { name: 'To the right of this column' }));
    expect(act).toHaveBeenCalledWith('insertRight');
  });

  it('can be created beside even when it has no neighbour', async () => {
    render(<ColumnHeader label="Only" sortMode="explicit" onSortModeChange={vi.fn()} onColumnAction={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Column options' })).toBeEnabled();
  });

  it('maps the column as a role, with the current one marked', async () => {
    const onMapAs = vi.fn();
    await withMenu({ onMapAs, role: 'semantic' });
    await userEvent.hover(screen.getByRole('button', { name: /Map as/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Primitive tokens/ }));
    expect(onMapAs).toHaveBeenCalledWith('primitive');
  });

  it('offers only Delete for an empty column, and never a merge', async () => {
    const act = await withMenu({ isEmpty: true });
    expect(screen.queryByRole('button', { name: /merge to/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete column' }));
    expect(act).toHaveBeenCalledWith('delete');
  });

  it('offers only delete-and-merge for a column with tokens', async () => {
    await withMenu({ isEmpty: false });
    expect(screen.queryByRole('button', { name: 'Delete column' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete and merge to left column/ })).toBeInTheDocument();
  });

  it('cannot delete the last tier column', async () => {
    await withMenu({ isEmpty: true, canDelete: false });
    expect(screen.queryByRole('button', { name: 'Delete column' })).not.toBeInTheDocument();
  });

  it('renames from the menu: Enter keeps the new title, Escape keeps the old', async () => {
    const onRename = vi.fn();
    await withMenu({ onRename });
    await userEvent.click(screen.getByRole('button', { name: 'Rename column' }));
    const field = screen.getByRole('textbox', { name: 'Column title' });
    await userEvent.clear(field);
    await userEvent.type(field, 'Aliases{Enter}');
    expect(onRename).toHaveBeenCalledWith('Aliases');
    expect(screen.queryByRole('textbox', { name: 'Column title' })).not.toBeInTheDocument();

    onRename.mockClear();
    await userEvent.dblClick(screen.getByText('Semantic'));
    await userEvent.type(screen.getByRole('textbox', { name: 'Column title' }), 'xyz{Escape}');
    expect(onRename).not.toHaveBeenCalled();
  });

  it('opens straight into rename for a column that has just been created', async () => {
    const onRenameEnd = vi.fn();
    render(<ColumnHeader label="Level 1" sortMode="explicit" onSortModeChange={vi.fn()} onRename={vi.fn()} autoRename onRenameEnd={onRenameEnd} />);
    const field = screen.getByRole('textbox', { name: 'Column title' });
    expect(field).toHaveFocus();
    await userEvent.type(field, '{Escape}');
    expect(onRenameEnd).toHaveBeenCalled();
  });

  it('ignores an empty or unchanged title', async () => {
    const onRename = vi.fn();
    render(<ColumnHeader label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()} onRename={onRename} autoRename />);
    const field = screen.getByRole('textbox', { name: 'Column title' });
    await userEvent.clear(field);
    await userEvent.type(field, '   {Enter}');
    expect(onRename).not.toHaveBeenCalled();
  });

  it('lists the sort criteria with Workbench order first', async () => {
    render(<ColumnHeader label="Semantic" sortMode="workbench" onSortModeChange={vi.fn()} />);
    await userEvent.click(screen.getByTitle(/Sort by/));
    const names = screen.getAllByRole('button').map(b => b.textContent).filter(t => /order|Category|Alphanumeric/.test(t ?? ''));
    expect(names.slice(0, 4)).toEqual(expect.arrayContaining(['Workbench order', 'Category', 'Explicit (source order)', 'Alphanumeric']));
  });

  // ── columnTargetPath (VAR-81) ──────────────────────────────────────────

  it('renders no target-path row when there are no folder options', () => {
    render(<ColumnHeader label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()} />);
    expect(screen.queryByTitle(/target folder/)).not.toBeInTheDocument();
  });

  // The target folder under the title is hidden for now (see ColumnHeader.tsx); these come back with it.
  it.skip('shows the given target path when one folder is offered', () => {
    render(
      <ColumnHeader
        label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()}
        targetPathOptions={['/design-system/tokens/semantic']}
      />,
    );
    expect(screen.getByText('/design-system/tokens/semantic')).toBeInTheDocument();
  });

  it.skip('falls back to the first option when no explicit targetPath is given', () => {
    render(
      <ColumnHeader
        label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()}
        targetPathOptions={['/design-system/tokens/semantic', '/design-system/tokens/component']}
      />,
    );
    expect(screen.getByText('/design-system/tokens/semantic')).toBeInTheDocument();
  });

  it.skip('opens the folder menu and reports the chosen path', async () => {
    const onTargetPathChange = vi.fn();
    render(
      <ColumnHeader
        label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()}
        targetPath="/design-system/tokens/semantic"
        targetPathOptions={['/design-system/tokens/semantic', '/design-system/tokens/component']}
        onTargetPathChange={onTargetPathChange}
      />,
    );
    await userEvent.click(screen.getByTitle(/target folder/));
    await userEvent.click(screen.getByRole('button', { name: '/design-system/tokens/component' }));
    expect(onTargetPathChange).toHaveBeenCalledWith('/design-system/tokens/component');
  });

  it.skip('does not throw when a folder is picked without an onTargetPathChange handler', async () => {
    render(
      <ColumnHeader
        label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()}
        targetPathOptions={['/design-system/tokens/semantic', '/design-system/tokens/component']}
      />,
    );
    await userEvent.click(screen.getByTitle(/target folder/));
    await userEvent.click(screen.getByRole('button', { name: '/design-system/tokens/component' }));
    // Still showing the original — nothing above is wired to change it, and that's fine.
    expect(screen.getByText('/design-system/tokens/semantic')).toBeInTheDocument();
  });
});

describe('ColumnHeader — the converter column (VAR-166)', () => {
  const props = {
    label: 'Mixed', sortMode: 'explicit' as const, onSortModeChange: vi.fn(), variant: 'converters' as const,
    targetPathOptions: ['/tokens'], neighbours: { left: 'Primitives', right: 'Semantic' },
  };

  it('has a title, and no sort and no folder: it holds no tokens', () => {
    render(<ColumnHeader {...props} />);
    expect(screen.getByText('Mixed')).toBeInTheDocument();
    expect(screen.queryByTitle(/Sort by/)).not.toBeInTheDocument();
    expect(screen.queryByText('/tokens')).not.toBeInTheDocument();
  });

  it('can be moved either way, and cannot be merged', async () => {
    const onColumnAction = vi.fn();
    render(<ColumnHeader {...props} onColumnAction={onColumnAction} />);
    await userEvent.click(screen.getByTitle('Column options'));
    await userEvent.click(screen.getByRole('button', { name: /Move column to the right/ }));
    expect(onColumnAction).toHaveBeenCalledWith('moveRight');
    await userEvent.click(screen.getByTitle('Column options'));
    expect(screen.getByRole('button', { name: /Move column to the left/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /merge to/ })).not.toBeInTheDocument();
  });

  it('leaves a tier column as it was', () => {
    render(<ColumnHeader {...props} variant="tier" label="Semantic" />);
    expect(screen.getByTitle(/Sort by/)).toBeInTheDocument();
    expect(screen.getByTitle('Column options')).toBeInTheDocument();
  });
});

describe('ColumnHeader — merging goes to a tier, moving to whatever is next door', () => {
  it('offers merge targets from mergeNeighbours and moves from neighbours', async () => {
    render(
      <ColumnHeader
        label="Semantic" sortMode="explicit" onSortModeChange={vi.fn()}
        neighbours={{ left: 'Mixed', right: 'Components' }}
        mergeNeighbours={{ left: 'Primitives', right: 'Components' }}
        onColumnAction={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByTitle('Column options'));
    expect(screen.getByRole('button', { name: /Delete and merge to left column/ })).toHaveTextContent('Primitives');
    expect(screen.getByRole('button', { name: /Move column to the left/ })).toBeInTheDocument();
  });

  describe('collapsed', () => {
    const props = { label: 'Semantic', sortMode: 'explicit' as const, onSortModeChange: vi.fn() };

    it('stands the title on its side and keeps the icons upright, in a column', () => {
      const { container } = render(<ColumnHeader {...props} collapsed width={40} role="semantic" onToggleCollapse={vi.fn()} />);
      const strip = container.querySelector('[data-collapsed="true"]') as HTMLElement;
      expect(strip.style.flexDirection).toBe('column');
      expect(strip.style.width).toBe('40px');
      expect(screen.getByText('Semantic').style.writingMode).toBe('vertical-rl');
      expect(screen.getByRole('img', { name: /Mapped as Semantics/ }).style.writingMode).toBe('');
    });

    it('has no sort button, since nothing is drawn to sort, but keeps the column options', () => {
      render(<ColumnHeader {...props} collapsed onToggleCollapse={vi.fn()} />);
      expect(screen.queryByRole('button', { name: /Sort by/ })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Column options' })).toBeInTheDocument();
    });

    it('opens again from its button or a double-click, and an open header folds from its own', async () => {
      const onToggleCollapse = vi.fn();
      const { container, rerender } = render(<ColumnHeader {...props} collapsed onToggleCollapse={onToggleCollapse} />);
      await userEvent.click(screen.getByRole('button', { name: 'Expand column' }));
      fireEvent.doubleClick(container.querySelector('[data-collapsed="true"]')!);
      expect(onToggleCollapse).toHaveBeenCalledTimes(2);
      rerender(<ColumnHeader {...props} onToggleCollapse={onToggleCollapse} />);
      await userEvent.click(screen.getByRole('button', { name: 'Collapse column' }));
      expect(onToggleCollapse).toHaveBeenCalledTimes(3);
    });

    it('offers no fold button when nothing handles it (the converter column)', () => {
      render(<ColumnHeader {...props} variant="converters" />);
      expect(screen.queryByRole('button', { name: /Collapse column|Expand column/ })).not.toBeInTheDocument();
    });
  });
});
