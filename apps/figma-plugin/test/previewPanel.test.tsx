// The panel on the right, as the VS Code app has it, adapted for Figma: no file or line, the link chain instead.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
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
// blue ← brand ← action ← button, and ink on its own.
const graph = () => ({
  tokens: [tok('--blue', '#1683ff'), tok('--brand', 'var(--blue)', 1), tok('--action', 'var(--brand)', 2), tok('--button', 'var(--action)', 2), tok('--ink', '#111111')],
  collections: [], files: ['Global'], tiers: {}, tflowCollections: [],
});
const open = async () => { render(<App />); await fromMain({ type: 'graph', graph: graph() }); };
const card = (name: string) => document.querySelector(`.react-flow__node[data-id="${name}"]`) as HTMLElement;
const panel = () => document.getElementById('ta-preview-panel');
const chain = () => within(screen.getByRole('list', { name: 'Link chain' }));

describe('the panel on the right', () => {
  it('opens on the card selected, named by its Figma path, with no file and no line', async () => {
    await open();
    expect(panel()).toBeNull();
    fireEvent.click(card('--action'));
    expect(panel()).not.toBeNull();
    expect(within(panel()!).getAllByText('Global/action').length).toBeGreaterThan(0);
    expect(document.getElementById('ta-preview-token-file')).toBeNull();
    expect(within(panel()!).queryByText('File')).toBeNull();
  });

  it('shows the link chain: where the value comes from, this one, then what takes it', async () => {
    await open();
    fireEvent.click(card('--action'));
    const rows = chain().getAllByRole('listitem').map(li => li.textContent);
    expect(rows).toEqual(['Global/blue#1683ff', 'Global/brand', 'Global/action', 'Global/button']);
    expect(chain().getAllByRole('listitem')[2]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('2 links up · 1 variable takes its value')).toBeInTheDocument();
  });

  it('says so for a variable that holds its own value and that nothing takes', async () => {
    await open();
    fireEvent.click(card('--ink'));
    expect(screen.getByText('Holds its own value · nothing takes its value')).toBeInTheDocument();
  });

  it('pans to a step of the chain when it is clicked', async () => {
    await open();
    fireEvent.click(card('--action'));
    // A missing card says so; one that is drawn is panned to, silently.
    fireEvent.click(chain().getByText('Global/blue').closest('button')!);
    expect(screen.queryByText(/isn't on the canvas/)).toBeNull();
  });

  it('closes, and stays closed until another card is selected', async () => {
    await open();
    fireEvent.click(card('--action'));
    fireEvent.click(screen.getByTitle('Close panel'));
    expect(panel()).toBeNull();
    fireEvent.click(card('--brand'));
    expect(panel()).not.toBeNull();
  });

  it('has a grip to resize it', async () => {
    await open();
    fireEvent.click(card('--action'));
    expect(screen.getByRole('separator', { name: 'Resize panel' })).toBeInTheDocument();
  });
});
