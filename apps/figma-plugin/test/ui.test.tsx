import { render, screen, act, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/ui/App';
import { onMainMessage } from '../src/ui/bridge';
import { themeFromClasses } from '../src/ui/theme';

afterEach(() => { document.documentElement.className = ''; });

describe('themeFromClasses', () => {
  it('reads the class Figma puts on <html>', () => {
    const classes = (...names: string[]) => ({ contains: (n: string) => names.includes(n) });
    expect(themeFromClasses(classes('figma-dark'))).toBe('dark');
    expect(themeFromClasses(classes('figma-light'))).toBe('light');
    expect(themeFromClasses(classes())).toBe('light');
  });
});

describe('onMainMessage', () => {
  const post = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));

  it('hands over a well-formed message from the main thread, unwrapped', () => {
    const seen = vi.fn();
    const off = onMainMessage(seen);
    const init = { type: 'init', protocol: 1, pluginVersion: '0.0.1', fileName: 'DS', editorType: 'figma' };
    post({ pluginMessage: init });
    expect(seen).toHaveBeenCalledWith(init);
    off();
  });

  it('ignores messages meant for something else, and stops after unsubscribing', () => {
    const seen = vi.fn();
    const off = onMainMessage(seen);
    post({ pluginMessage: { type: 'something-else' } });
    post('hello');
    post(null);
    off();
    post({ pluginMessage: { type: 'init', protocol: 1, pluginVersion: 'v', fileName: 'x', editorType: 'figma' } });
    expect(seen).not.toHaveBeenCalled();
  });
});

describe('App', () => {
  it('previews the shared canvas with a sample graph outside Figma, and says so', () => {
    render(<App />);
    expect(screen.getByText(/sample graph/i)).toBeInTheDocument();
    expect(screen.getByText('Variables/brand-primary')).toBeInTheDocument();
  });

  it('follows the Figma theme class', async () => {
    const { container } = render(<App />);
    expect(container.querySelector('[data-theme]')).toHaveAttribute('data-theme', 'light');
    await act(async () => { document.documentElement.className = 'figma-dark'; });
    expect(container.querySelector('[data-theme]')).toHaveAttribute('data-theme', 'dark');
  });
});

describe('panning, as in the VS Code app', () => {
  it('pans on a held Space, and a plain drag selects, so a button on the canvas is not lost to a pan', () => {
    const { container } = render(<App />);
    const flow = () => container.querySelector('.react-flow')!;
    expect(flow()).not.toHaveClass('vc-space-pan');
    fireEvent.keyDown(window, { code: 'Space' });
    expect(flow()).toHaveClass('vc-space-pan');
    fireEvent.keyUp(window, { code: 'Space' });
    expect(flow()).not.toHaveClass('vc-space-pan');
  });

  it('leaves Space to a text field', () => {
    const { container } = render(<App />);
    fireEvent.keyDown(screen.getByRole('textbox', { name: /filter tokens by name/i }), { code: 'Space' });
    expect(container.querySelector('.react-flow')).not.toHaveClass('vc-space-pan');
  });
});

describe('the sidebar, collapsed and resized', () => {
  const sidebar = (container: HTMLElement) => container.querySelector('#ta-sidebar, .sidebar') as HTMLElement;

  it('collapses to a strip with the toggle, and opens again at the width it had', () => {
    const { container } = render(<App />);
    expect(sidebar(container)).toHaveStyle({ width: '164px' });
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(sidebar(container)).toHaveStyle({ width: '64px' });
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(sidebar(container)).toHaveStyle({ width: '164px' });
  });

  it('is resized by the grip, and collapses when dragged narrow enough', () => {
    const { container } = render(<App />);
    const grip = screen.getByRole('separator', { name: 'Resize sidebar' });
    fireEvent.mouseDown(grip, { clientX: 164 });
    fireEvent.mouseMove(window, { clientX: 184 });
    expect(sidebar(container)).toHaveStyle({ width: '184px' });
    fireEvent.mouseMove(window, { clientX: 90 });
    expect(sidebar(container)).toHaveStyle({ width: '64px' });
    fireEvent.mouseUp(window);
  });
});

describe('App — the file\'s variables', () => {
  const fromMain = async (message: unknown) => act(async () => {
    window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: message } }));
  });
  const tok = (name: string, rawValue: string, level = 0) => ({
    name, rawValue, level, type: 'color', file: 'Global', refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]),
  });
  const graph = (over: Record<string, unknown> = {}) => ({
    tokens: [tok('--blue-500', '#1683ff'), tok('--brand', 'var(--blue-500)', 1)],
    collections: [], files: ['Global'], tiers: {}, tflowCollections: [], ...over,
  });

  it('draws the graph the main thread sends, in place of the sample', async () => {
    render(<App />);
    await fromMain({ type: 'graph', graph: graph() });
    expect(screen.getByText('Global/blue-500')).toBeInTheDocument();
    expect(screen.getByText('Global/brand')).toBeInTheDocument();
    expect(screen.queryByText('Variables/brand-primary')).not.toBeInTheDocument();
    expect(screen.getByText('2 variables')).toBeInTheDocument();
  });

  it('shows a link as "→ name", never as CSS', async () => {
    const { container } = render(<App />);
    await fromMain({ type: 'graph', graph: graph() });
    expect(screen.getByText('→ Global/blue-500')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/var\(--/);
  });

  it('counts a variable once, however many modes it has', async () => {
    render(<App />);
    await fromMain({ type: 'graph', graph: graph({ tokens: [tok('--a', '#111'), { ...tok('--a', '#222'), theme: 'dark' }] }) });
    expect(screen.getByText('1 variable')).toBeInTheDocument();
  });

  it('counts what could not be mapped, and lists it on hover', async () => {
    render(<App />);
    await fromMain({ type: 'graph', graph: graph({ diagnostics: ['"x" has a value this plugin cannot read yet.', 'Another.'] }) });
    expect(screen.getByText('2 notes')).toHaveAttribute('title', '"x" has a value this plugin cannot read yet.\nAnother.');
  });

  it('says so for a file with no collections, outside Figma where nothing can be created', async () => {
    render(<App />);
    await fromMain({ type: 'graph', graph: graph({ tokens: [], files: [] }) });
    expect(screen.getByRole('status')).toHaveTextContent(/no variables yet/i);
  });

  it('counts each category of the file in the sidebar', async () => {
    render(<App />);
    await fromMain({ type: 'graph', graph: graph({ tokens: [{ ...tok('--blue-500', '#1683ff'), dtcgType: 'color' }, { ...tok('--gap', '4px'), dtcgType: 'dimension' }] }) });
    const count = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) }).querySelector('.category-filter__count')?.textContent;
    expect(count('Color')).toBe('1');
    expect(count('Number')).toBe('1');
    expect(count('Boolean')).toBe('0');
  });

  it('draws a collection with no variables as a column with its name', async () => {
    render(<App />);
    await fromMain({ type: 'graph', graph: graph({ tokens: [] }) });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('/Global')).toBeInTheDocument();
  });

  it('says so when the variables could not be read', async () => {
    render(<App />);
    await fromMain({ type: 'readFailed', message: 'The file is read-only.' });
    expect(screen.getByRole('status')).toHaveTextContent('The variables could not be read: The file is read-only.');
  });

  describe('when the file changes while the plugin is open', () => {
    const set = (id: string, members: ReturnType<typeof tok>[]) => ({
      id, prefix: id, label: id.replace(/^--/, ''), tokens: members, type: 'color', level: 0, file: 'Global',
    });

    it('updates the card that changed and leaves the others as they were, not drawn again', async () => {
      render(<App />);
      await fromMain({ type: 'graph', graph: graph() });
      const untouched = screen.getByText('Global/blue-500').closest('.react-flow__node');
      await fromMain({ type: 'graph', graph: graph({ tokens: [tok('--blue-500', '#1683ff'), tok('--brand', 'var(--blue-500)', 1), tok('--accent', '#ff00aa', 1)] }) });
      expect(screen.getByText('Global/accent')).toBeInTheDocument();
      expect(screen.getByText('Global/blue-500').closest('.react-flow__node')).toBe(untouched);
      expect(untouched).toBeInTheDocument();
    });

    it('drops a card whose variable was deleted', async () => {
      render(<App />);
      await fromMain({ type: 'graph', graph: graph() });
      await fromMain({ type: 'graph', graph: graph({ tokens: [tok('--blue-500', '#1683ff')] }) });
      expect(screen.queryByText('Global/brand')).not.toBeInTheDocument();
      expect(screen.getByText('Global/blue-500')).toBeInTheDocument();
    });

    it('keeps a set open', async () => {
      const members = [tok('--blue-100', '#dce8ff'), tok('--blue-900', '#001f5c')];
      const withSet = (extra: ReturnType<typeof tok>[] = []) =>
        graph({ tokens: [...members, ...extra], collections: [set('--blue', members)] });
      render(<App />);
      await fromMain({ type: 'graph', graph: withSet() });
      await act(async () => { screen.getByLabelText('Expand members').click(); });
      expect(screen.getByLabelText('Collapse members')).toBeInTheDocument();
      await fromMain({ type: 'graph', graph: withSet([tok('--other', '#123456', 1)]) });
      expect(screen.getByLabelText('Collapse members')).toBeInTheDocument();
    });

    it('does not keep open a set that was deleted, if one of that name comes back', async () => {
      const members = [tok('--blue-100', '#dce8ff'), tok('--blue-900', '#001f5c')];
      const withSet = graph({ tokens: members, collections: [set('--blue', members)] });
      render(<App />);
      await fromMain({ type: 'graph', graph: withSet });
      await act(async () => { screen.getByLabelText('Expand members').click(); });
      await fromMain({ type: 'graph', graph: graph({ tokens: [] }) });
      await fromMain({ type: 'graph', graph: withSet });
      expect(screen.getByLabelText('Expand members')).toBeInTheDocument();
    });
  });
});
