// The header and the floating toolbar of the mockups (Header - TopNavBar, ta-header-filter-toolbar), in the plugin.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/ui/App';

const sent = vi.fn();
const realParent = Object.getOwnPropertyDescriptor(window, 'parent');
beforeEach(() => {
  sent.mockClear();
  Object.defineProperty(window, 'parent', { configurable: true, value: { postMessage: sent } });
});
afterEach(() => { if (realParent) { Object.defineProperty(window, 'parent', realParent); } });

const fromMain = async (message: unknown) => act(async () => {
  window.dispatchEvent(new MessageEvent('message', { data: { pluginMessage: message } }));
});
const tok = (name: string, rawValue: string, level = 0) => ({
  name, rawValue, level, type: 'color', file: 'Global', dtcgType: 'color',
  refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]),
});
const graph = (over: Record<string, unknown> = {}) => ({
  tokens: [tok('--blue', '#1683ff'), tok('--brand', 'var(--blue)'), tok('--ink', '#111111')],
  collections: [], files: ['Global'], tiers: {}, tflowCollections: [], ...over,
});
const open = async (g: unknown = graph()) => { const view = render(<App />); await fromMain({ type: 'graph', graph: g }); return view; };
const root = (c: HTMLElement) => c.querySelector('[data-theme]') as HTMLElement;
const faint = (name: string) => (document.querySelector(`[data-id="${name}"]`) as HTMLElement | null)?.style.opacity === '0.25';
const card = (name: string) => document.querySelector(`[data-id="${name}"]`) as HTMLElement;

describe('the header', () => {
  it('has the brand, the search, add, help, preferences and the theme switch, and no setup or reload', async () => {
    await open();
    expect(screen.getByText(/var\(anvas/i)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /filter tokens by name/i })).toBeInTheDocument();
    for (const title of ['Add token', 'Help', 'Preferences', 'System theme', 'Dark mode', 'Light mode']) { expect(screen.getByTitle(title)).toBeInTheDocument(); }
    for (const title of ['Project setup', 'Reload view']) { expect(screen.queryByTitle(title)).toBeNull(); }
  });

  it('adds a variable from the + button\'s menu, in the dialog the footer link opens', async () => {
    await open();
    fireEvent.click(screen.getByTitle('Add token'));
    for (const item of ['Single variable', 'Colour modifier', 'Generate Colour Shades', 'Generate Spacing Set']) {
      expect(screen.getByText(item)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByText('Single variable'));
    expect(await screen.findByPlaceholderText(/#1683ff, 16px/)).toBeInTheDocument();
  });

  it('adds a collection first when the file has none', async () => {
    await open(graph({ tokens: [], files: [] }));
    fireEvent.click(screen.getByTitle('Add token'));
    expect(await screen.findByPlaceholderText('Brand')).toBeInTheDocument();
  });

  it('draws the + off outside Figma, where nothing can be written', async () => {
    Object.defineProperty(window, 'parent', { configurable: true, value: window });
    await open();
    expect(screen.getByTitle('Add token')).toBeDisabled();
  });

  it('opens a help dialog, and closes it', async () => {
    await open();
    fireEvent.click(screen.getByTitle('Help'));
    expect(await screen.findByText('How it works')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByText('How it works')).toBeNull();
  });

  it('follows Figma\'s theme until the switch is used, then keeps to it', async () => {
    const { container } = await open();
    expect(root(container).dataset.theme).toBe('light');
    fireEvent.click(screen.getByTitle('Dark mode'));
    expect(root(container).dataset.theme).toBe('dark');
    fireEvent.click(screen.getByTitle('Light mode'));
    expect(root(container).dataset.theme).toBe('light');
    fireEvent.click(screen.getByTitle('System theme'));
    expect(root(container).dataset.theme).toBe('light');
  });
});

describe('the floating toolbar', () => {
  it('has the grip, the chain toggles and the layout switch, and no @import button', async () => {
    await open();
    const bar = screen.getByRole('toolbar', { name: 'Canvas filters' });
    expect(bar).toContainElement(screen.getByRole('button', { name: 'Highlight Token Chain' }));
    expect(bar).toContainElement(screen.getByRole('button', { name: 'Hide ghosts' }));
    expect(bar).toContainElement(screen.getByRole('button', { name: 'Move toolbar' }));
    expect(screen.getByRole('group', { name: 'Canvas layout' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /@import/i })).toBeNull();
  });

  it('keeps Hide ghosts off until the chain is highlighted', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Hide ghosts' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Highlight Token Chain' }));
    expect(screen.getByRole('button', { name: 'Highlight Token Chain' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Hide ghosts' })).not.toBeDisabled();
  });

  it('fades what is not linked to the card selected, and hides it with Hide ghosts', async () => {
    await open();
    fireEvent.click(card('--brand'));
    fireEvent.click(screen.getByRole('button', { name: 'Highlight Token Chain' }));
    expect(faint('--ink')).toBe(true);
    expect(faint('--blue')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Hide ghosts' }));
    expect(card('--ink')).toBeNull();
    expect(card('--blue')).not.toBeNull();
    // Off again: everything is back at full strength.
    fireEvent.click(screen.getByRole('button', { name: 'Highlight Token Chain' }));
    expect(card('--ink')).not.toBeNull();
    expect(faint('--ink')).toBe(false);
  });

  it('is driven by I as well: highlight, then hide the ghosts, then back to highlight, then off', async () => {
    await open();
    fireEvent.click(card('--brand'));
    const press = () => fireEvent.keyDown(window, { key: 'i' });
    press();
    expect(faint('--ink')).toBe(true);
    press();
    expect(card('--ink')).toBeNull();
    press();
    expect(faint('--ink')).toBe(true);
    press();
    expect(faint('--ink')).toBe(false);
  });

  it('holds the isolation on the cards it shows with Alt-I, whatever is selected next', async () => {
    await open();
    fireEvent.click(card('--brand'));
    fireEvent.keyDown(window, { key: 'i', code: 'KeyI', altKey: true });
    expect(screen.getByRole('button', { name: 'Highlight Token Chain' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(card('--ink'));
    expect(faint('--ink')).toBe(true);           // still isolated on --brand
    fireEvent.keyDown(window, { key: 'i', code: 'KeyI', altKey: true });
    fireEvent.click(card('--ink'));
    expect(faint('--ink')).toBe(false);          // released: it follows the selection again
  });
});
