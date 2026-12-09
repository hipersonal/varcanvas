import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Sidebar } from './Sidebar';

const files = ['tokens/colors.css', 'card.css'];

describe('Sidebar — hide tokens not selected on files (VAR-131)', () => {
  it('has the toggle in the FILES header, keeping its id', () => {
    const { container } = render(<Sidebar files={files} onHideNonActiveFileChange={() => {}} />);
    const header  = container.querySelector('#ta-sidebar-files-header')!;
    const toggle  = container.querySelector('#ta-sidebar-toggle-active-file');
    expect(toggle).not.toBeNull();
    expect(header.contains(toggle)).toBe(true);
    expect(screen.getByRole('button', { name: 'Hide tokens not selected on files' })).toBeInTheDocument();
  });

  it('reports the flipped value when clicked', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Sidebar files={files} hideNonActiveFile={false} onHideNonActiveFileChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide tokens not selected on files' }));
    expect(onChange).toHaveBeenLastCalledWith(true);

    rerender(<Sidebar files={files} hideNonActiveFile onHideNonActiveFileChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide tokens not selected on files' }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('is left out when nothing handles it', () => {
    const { container } = render(<Sidebar files={files} />);
    expect(container.querySelector('#ta-sidebar-toggle-active-file')).toBeNull();
  });
});

describe('Sidebar — multi-file selection (VAR-78)', () => {
  it('selects a single file on plain click', async () => {
    const onFileClick = vi.fn();
    render(<Sidebar files={files} activeFiles={new Set()} onFileClick={onFileClick} />);
    const button = screen.getByTitle('tokens/colors.css — Ctrl+click to multi-select');
    await userEvent.click(button);
    expect(onFileClick).toHaveBeenCalledWith('tokens/colors.css', false);
  });

  it('adds/removes a file on Ctrl+click', () => {
    const onFileClick = vi.fn();
    render(<Sidebar files={files} activeFiles={new Set()} onFileClick={onFileClick} />);
    const button = screen.getByTitle('tokens/colors.css — Ctrl+click to multi-select');
    fireEvent.click(button, { ctrlKey: true });
    expect(onFileClick).toHaveBeenCalledWith('tokens/colors.css', true);
  });

  it('shows selected files with active styling', () => {
    const activeFiles = new Set(['tokens/colors.css']);
    const { container } = render(<Sidebar files={files} activeFiles={activeFiles} onFileClick={() => {}} />);
    const activeBtn = container.querySelector('#ta-file-colors-css-select');
    const inactiveBtn = container.querySelector('#ta-file-card-css-select');
    expect(activeBtn?.parentElement?.style.borderLeft).toContain('solid');
    expect(inactiveBtn?.parentElement?.style.borderLeft).toContain('transparent');
  });
});

describe('Sidebar — category tree (VAR-130, Figma nav-filters)', () => {
  const labels = () => [...document.querySelectorAll('#ta-sidebar-categories button')].map(b => b.textContent);

  it('lists the nav-filters tree in its order, with the unsupported rows disabled', () => {
    render(<Sidebar />);
    expect(labels()).toEqual([
      'Color', 'sets', 'Numerical', 'Spacing (px/pts)', 'Timing (ms)',
      'Font', 'String', 'Composite', 'Effects', 'Selectors', 'Animation', 'Boolean',
    ]);
    expect(document.querySelector('#ta-sidebar-cat-selectors')).toHaveAttribute('aria-disabled', 'true');
    for (const id of ['timing', 'animation', 'boolean']) {
      expect(document.querySelector(`#ta-sidebar-cat-${id}`)).not.toHaveAttribute('aria-disabled');
    }
    expect(document.querySelector('#ta-sidebar-cat-spacing')).not.toHaveAttribute('aria-disabled');
  });

  it('indents the children of a category with an elbow', () => {
    render(<Sidebar />);
    expect(document.querySelector('#ta-sidebar-cat-spacing .category-filter__elbow')).not.toBeNull();
    expect(document.querySelector('#ta-sidebar-cat-numerical .category-filter__elbow')).toBeNull();
  });

  it('reports the category id on click, and not for a disabled row', async () => {
    const onCategoryClick = vi.fn();
    render(<Sidebar onCategoryClick={onCategoryClick} />);
    await userEvent.click(document.querySelector('#ta-sidebar-cat-numerical') as HTMLElement);
    expect(onCategoryClick).toHaveBeenCalledWith('numerical', false);
    await userEvent.click(document.querySelector('#ta-sidebar-cat-selectors') as HTMLElement);
    expect(onCategoryClick).toHaveBeenCalledTimes(1);
  });

  it('tells a Cmd/Ctrl-click from a plain one', () => {
    const onCategoryClick = vi.fn();
    render(<Sidebar onCategoryClick={onCategoryClick} />);
    const row = document.querySelector('#ta-sidebar-cat-numerical') as HTMLElement;
    fireEvent.click(row, { metaKey: true });
    fireEvent.click(row, { ctrlKey: true });
    expect(onCategoryClick.mock.calls).toEqual([['numerical', true], ['numerical', true]]);
  });

  it('shows the active category as pressed', () => {
    render(<Sidebar activeCategories={new Set(['spacing'])} />);
    expect(document.querySelector('#ta-sidebar-cat-spacing')).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('#ta-sidebar-cat-numerical')).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows every selected category as pressed (VAR-200)', () => {
    render(<Sidebar activeCategories={new Set(['numerical', 'font'])} />);
    expect(document.querySelector('#ta-sidebar-cat-numerical')).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('#ta-sidebar-cat-font')).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('#ta-sidebar-cat-color')).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('Sidebar — FILES height handle', () => {
  const handle = (c: HTMLElement) => c.querySelector('#ta-sidebar-spacer + div') as HTMLElement;
  const drag = (el: HTMLElement, from: number, to: number) => {
    fireEvent.mouseDown(el, { clientY: from });
    fireEvent.mouseMove(window, { clientY: to });
    fireEvent.mouseUp(window);
  };

  it('sits between the categories and the files', () => {
    const { container } = render(<Sidebar files={files} />);
    expect(handle(container)).toHaveStyle({ cursor: 'row-resize' });
    expect(handle(container).nextElementSibling?.id).toBe('ta-sidebar-files-header');
  });

  it('dragging up makes the list taller, and reports the new height', () => {
    const onFilesHeightChange = vi.fn();
    const { container } = render(<Sidebar files={files} filesHeight={100} onFilesHeightChange={onFilesHeightChange} />);
    drag(handle(container), 300, 270);
    expect(onFilesHeightChange).toHaveBeenCalledWith(130);
    expect(container.querySelector('#files-list')).toHaveStyle({ height: '130px' });
  });

  it('dragging down shrinks it, but never below the floor', () => {
    const onFilesHeightChange = vi.fn();
    const { container } = render(<Sidebar files={files} filesHeight={100} onFilesHeightChange={onFilesHeightChange} />);
    drag(handle(container), 300, 900);
    expect(onFilesHeightChange).toHaveBeenLastCalledWith(40);
  });

  it('starts from the remembered height', () => {
    const { container } = render(<Sidebar files={files} filesHeight={180} />);
    expect(container.querySelector('#files-list')).toHaveStyle({ height: '180px' });
  });

  it('keeps the default layout until it has been dragged', () => {
    const { container } = render(<Sidebar files={files} />);
    expect((container.querySelector('#files-list') as HTMLElement).style.height).toBe('');
  });
});

describe('Sidebar — FILES height handle, cramped layout', () => {
  it('never shrinks the list when dragging up, even if the measured room is smaller', () => {
    const onFilesHeightChange = vi.fn();
    const { container } = render(<Sidebar files={files} onFilesHeightChange={onFilesHeightChange} />);
    // jsdom measures nothing, so say the list is naturally 139px tall while the sidebar has room for ~100.
    const root = container.firstElementChild as HTMLElement;
    Object.defineProperty(root, 'clientHeight', { value: 400 });
    root.getBoundingClientRect = () => ({ top: 0, bottom: 400, height: 400 }) as DOMRect;
    (container.querySelector('#ta-sidebar-scroll') as HTMLElement).getBoundingClientRect = () => ({ top: 120 }) as DOMRect;
    Object.defineProperty(container.querySelector('#ta-sidebar-files-header'), 'offsetHeight', { value: 30 });
    Object.defineProperty(container.querySelector('#files-list'), 'offsetHeight', { value: 139 });

    const bar = container.querySelector('#ta-sidebar-spacer + div') as HTMLElement;
    fireEvent.mouseDown(bar, { clientY: 300 });
    fireEvent.mouseMove(window, { clientY: 280 });
    fireEvent.mouseUp(window);
    // Out of room, so it can't grow — but it keeps its natural height rather than snapping down to the ~100px of room.
    expect(onFilesHeightChange).toHaveBeenCalledWith(139);
  });
});

describe('Sidebar — variants (VAR-202)', () => {
  const variants = [
    { id: 'theme:light', axis: 'scheme' as const, label: 'Light', isDefault: true },
    { id: 'theme:dark',  axis: 'scheme' as const, label: 'Dark' },
    { id: 'theme:acme',  axis: 'brand'  as const, label: 'Acme' },
    { id: 'media:(min-width: 768px)', axis: 'media' as const, label: '≥ 768px' },
  ];

  it('is left out when the project has no variants', () => {
    render(<Sidebar />);
    expect(document.querySelector('#ta-sidebar-variants')).toBeNull();
  });

  it('sits between the categories and the files', () => {
    render(<Sidebar variants={variants} files={['a.css']} />);
    const cats  = document.querySelector('#ta-sidebar-categories')!;
    const vars  = document.querySelector('#ta-sidebar-variants')!;
    const files = document.querySelector('#ta-sidebar-files-header')!;
    expect(cats.compareDocumentPosition(vars) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(vars.compareDocumentPosition(files) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('groups rows under a parent per axis: schemes, brands and media', () => {
    render(<Sidebar variants={variants} />);
    expect(screen.getByRole('group', { name: 'Mode' })).toHaveTextContent('ModeLightDark');
    expect(screen.getByRole('group', { name: 'Themes' })).toHaveTextContent('ThemesAcme');
    expect(screen.getByRole('group', { name: 'Media' })).toHaveTextContent('Media≥ 768px');
  });

  it('makes Mode the "All": pressed while nothing is filtered, and it lifts every filter', async () => {
    const onVariantAllClick = vi.fn();
    const { rerender } = render(<Sidebar variants={variants} onVariantAllClick={onVariantAllClick} />);
    const schemes = () => document.querySelector('#ta-sidebar-variants-scheme-all');
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
    expect(schemes()).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(schemes() as HTMLElement);
    expect(onVariantAllClick).toHaveBeenCalledTimes(1);
    rerender(<Sidebar variants={variants} activeVariants={new Set(['theme:dark'])} onVariantAllClick={onVariantAllClick} />);
    expect(schemes()).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps Mode on its own axis only where there is no way to lift every filter', () => {
    render(<Sidebar variants={variants} />);
    expect(document.querySelector('#ta-sidebar-variants-all')).toBeNull();
    expect(document.querySelector('#ta-sidebar-variants-scheme-all')).toHaveAttribute('aria-disabled', 'true');
  });

  it('still offers an All row when the project has brands or breakpoints but no schemes', async () => {
    const onVariantAllClick = vi.fn();
    const noSchemes = variants.filter(v => v.axis !== 'scheme');
    render(<Sidebar variants={noSchemes} onVariantAllClick={onVariantAllClick} />);
    expect(screen.queryByRole('group', { name: 'Mode' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(onVariantAllClick).toHaveBeenCalledTimes(1);
  });

  it('lifts the filter on an axis from its parent row, which is disabled where that cannot be done', async () => {
    const onVariantAxisClick = vi.fn();
    const { rerender } = render(<Sidebar variants={variants} activeVariants={new Set(['theme:dark'])} onVariantAxisClick={onVariantAxisClick} />);
    expect(document.querySelector('#ta-sidebar-variants-scheme-all')).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(document.querySelector('#ta-sidebar-variants-scheme-all') as HTMLElement);
    expect(onVariantAxisClick).toHaveBeenCalledWith('scheme');
    rerender(<Sidebar variants={variants} />);
    expect(document.querySelector('#ta-sidebar-variants-scheme-all')).toHaveAttribute('aria-disabled', 'true');
  });

  it('shows the active variants as pressed and reports a click', async () => {
    const onVariantClick = vi.fn();
    render(<Sidebar variants={variants} activeVariants={new Set(['theme:dark'])} onVariantClick={onVariantClick} />);
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(screen.getByRole('button', { name: '≥ 768px' }));
    expect(onVariantClick).toHaveBeenCalledWith('media:(min-width: 768px)');
  });
});

describe('Sidebar — collapsing', () => {
  const categories = [
    { id: 'color' as const,     label: 'Color',     count: 12 },
    { id: 'numerical' as const, label: 'Numerical', count: 3 },
  ];

  it('has a button that asks to collapse, and says expand once collapsed', async () => {
    const onToggleCollapsed = vi.fn();
    const { rerender } = render(<Sidebar categories={categories} onToggleCollapsed={onToggleCollapsed} />);
    await userEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(onToggleCollapsed).toHaveBeenCalledTimes(1);
    rerender(<Sidebar categories={categories} collapsed onToggleCollapsed={onToggleCollapsed} />);
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
  });

  it('has no such button where nothing handles it', () => {
    render(<Sidebar categories={categories} />);
    expect(screen.queryByRole('button', { name: /sidebar/i })).toBeNull();
  });

  it('shows only the icon and the count of a category when collapsed, the name left to the tooltip', () => {
    const { container } = render(<Sidebar categories={categories} collapsed />);
    const row = screen.getByRole('button', { name: 'Color' });
    expect(row).toHaveClass('category-filter--compact');
    expect(row).toHaveAttribute('title', 'Color (12)');
    expect(row.querySelector('.category-filter__count')).toHaveTextContent('12');
    expect(container.querySelector('#ta-sidebar-categories-label')).not.toHaveTextContent('Categories');
  });

  it('keeps the name beside the icon when open', () => {
    render(<Sidebar categories={categories} />);
    expect(screen.getByRole('button', { name: /^Color/ })).not.toHaveClass('category-filter--compact');
    expect(screen.getByText('Categories')).toBeInTheDocument();
  });

  it('keeps filtering when collapsed', async () => {
    const onCategoryClick = vi.fn();
    render(<Sidebar categories={categories} collapsed onCategoryClick={onCategoryClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Numerical' }));
    expect(onCategoryClick).toHaveBeenCalledWith('numerical', false);
  });
});

describe('Sidebar — the files filter, folded', () => {
  const four = ['a.css', 'b.css', 'c.css', 'd.css'];

  it('folds the list away, leaving the title and how many files are selected', async () => {
    const { container } = render(<Sidebar files={four} activeFiles={new Set(['a.css', 'b.css'])} />);
    expect(container.querySelector('#files-list')).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Collapse files' }));
    expect(container.querySelector('#files-list')).toBeNull();
    expect(container.querySelector('#ta-sidebar-files-actions')).toBeNull();
    expect(screen.getByText('Files')).toBeInTheDocument();
    expect(screen.getByTitle('2 of 4 files selected')).toHaveTextContent('2/4');
    await userEvent.click(screen.getByRole('button', { name: 'Expand files' }));
    expect(container.querySelector('#files-list')).not.toBeNull();
  });

  it('is a count in the collapsed sidebar, with no list', () => {
    const { container } = render(<Sidebar files={four} activeFiles={new Set(['a.css'])} collapsed />);
    expect(container.querySelector('#files-list')).toBeNull();
    expect(container.querySelector('#ta-sidebar-files-header')).toBeNull();
    expect(screen.getByLabelText('1 of 4 files selected')).toHaveTextContent('1/4');
  });

  it('says, with nothing selected, that every file shows', () => {
    render(<Sidebar files={four} collapsed />);
    expect(screen.getByLabelText('No file selected: all 4 files show')).toHaveTextContent('0/4');
  });

  it('leaves the files out entirely where there are none, as before', () => {
    const { container } = render(<Sidebar collapsed />);
    expect(container.querySelector('#ta-sidebar-files-summary')).toBeNull();
  });
});
