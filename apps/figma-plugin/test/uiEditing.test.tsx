// Editing on the canvas inside Figma (VAR-210): what the UI sends the main thread, and what it says back.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/ui/App';

const sent = vi.fn();
const realParent = Object.getOwnPropertyDescriptor(window, 'parent');

// Inside Figma the UI has a parent window to post to; without one the canvas is a read-only preview.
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
  tokens: [tok('--blue', '#1683ff'), tok('--brand', 'var(--blue)', 1)],
  collections: [], files: ['Global', 'Tiers'], tiers: {}, tflowCollections: [], ...over,
});
const edits = () => sent.mock.calls.map(c => (c[0] as { pluginMessage: { type: string; edit?: unknown } }).pluginMessage)
  .filter(m => m.type === 'edit').map(m => m.edit);

async function open(g = graph()) {
  const view = render(<App />);
  await fromMain({ type: 'graph', graph: g });
  return view;
}

describe('editing a card', () => {
  it('sends a value typed on a card, and leaves the card as it was until the file answers', async () => {
    await open();
    fireEvent.click(screen.getByText('#1683ff'));
    const field = screen.getByDisplayValue('#1683ff');
    fireEvent.change(field, { target: { value: '#ff0000' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(edits()).toEqual([{ kind: 'value', name: '--blue', value: '#ff0000' }]);
    // No optimistic overlay: what shows is what the file says, which has not changed yet.
    expect(screen.getByText('#1683ff')).toBeInTheDocument();
  });

  it('shows what the file says once it answers', async () => {
    await open();
    await fromMain({ type: 'graph', graph: graph({ tokens: [tok('--blue', '#ff0000'), tok('--brand', 'var(--blue)', 1)] }) });
    expect(screen.getByText('#ff0000')).toBeInTheDocument();
  });

  it('says why an edit was not made, and the card still shows the file\'s value', async () => {
    await open();
    await fromMain({ type: 'editFailed', message: 'A colour is written #rrggbb, #rrggbbaa or rgb(…).' });
    expect(await screen.findByText(/A colour is written/)).toBeInTheDocument();
    expect(screen.getByText('#1683ff')).toBeInTheDocument();
  });

  it('does not offer to edit outside Figma', async () => {
    Object.defineProperty(window, 'parent', { configurable: true, value: window });
    render(<App />);
    await fromMain({ type: 'graph', graph: graph() });
    fireEvent.click(screen.getByText('#1683ff'));
    expect(screen.queryByDisplayValue('#1683ff')).not.toBeInTheDocument();
    expect(screen.queryByText('New variable')).not.toBeInTheDocument();
  });
});

describe('the card menu', () => {
  const menuOn = async (name: string) => {
    fireEvent.contextMenu(screen.getByText(name).closest('.react-flow__node')!);
    await screen.findByText('Duplicate');
  };

  it('duplicates a variable', async () => {
    await open();
    await menuOn('Global/brand');
    fireEvent.click(screen.getByText('Duplicate'));
    expect(edits()).toEqual([{ kind: 'duplicate', name: '--brand' }]);
  });

  it('remaps a variable to another type, from a submenu that marks the type it is', async () => {
    await open();
    await menuOn('Global/brand');
    fireEvent.mouseEnter(screen.getByText('Remap as…'));
    // The sidebar names the same types; the submenu is drawn last, in a portal.
    const choice = (label: string) => screen.getAllByText(label).at(-1)!;
    await screen.findAllByText('Color');
    expect(screen.getAllByText('Boolean')).toHaveLength(1);              // only the sidebar's: nothing can be made one here yet
    fireEvent.click(choice('Color'));                                    // it is one already: disabled
    expect(edits()).toEqual([]);
    fireEvent.click(choice('Number'));
    expect(edits()).toEqual([{ kind: 'remap', name: '--brand', to: 'FLOAT' }]);
  });

  it('deletes a variable nothing links to at once, since Figma\'s undo brings it back', async () => {
    await open();
    await menuOn('Global/brand');
    fireEvent.click(screen.getByText('Delete'));
    expect(edits()).toEqual([{ kind: 'delete', names: ['--brand'] }]);
  });

  it('asks before deleting one that others link to, and says which', async () => {
    await open();
    await menuOn('Global/blue');
    fireEvent.click(screen.getByText('Delete'));
    expect(edits()).toEqual([]);
    expect(screen.getByText('Delete Global/blue?')).toBeInTheDocument();
    expect(screen.getByText(/1 variable links to it: Global\/brand/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByText('Delete').at(-1)!);
    expect(edits()).toEqual([{ kind: 'delete', names: ['--blue'] }]);
  });

  it('does not delete when the question is cancelled', async () => {
    await open();
    await menuOn('Global/blue');
    fireEvent.click(screen.getByText('Delete'));
    fireEvent.click(screen.getByText('Cancel'));
    expect(edits()).toEqual([]);
    expect(screen.queryByText('Delete Global/blue?')).not.toBeInTheDocument();
  });
});

describe('a new variable', () => {
  const fill = (name: string, value: string) => {
    fireEvent.change(screen.getByPlaceholderText('colors/brand-accent'), { target: { value: name } });
    fireEvent.change(screen.getByPlaceholderText(/#1683ff, 16px/), { target: { value } });
  };

  it('is created once it has a name and a value, in the collection chosen', async () => {
    await open();
    fireEvent.click(screen.getByText('New variable'));
    fill('accent', '#ff00aa');
    fireEvent.change(screen.getByLabelText('Collection'), { target: { value: 'Tiers' } });
    fireEvent.click(screen.getByText('Create'));
    expect(edits()).toEqual([{ kind: 'create', name: 'accent', value: '#ff00aa', collection: 'Tiers' }]);
  });

  it('is not created without a value', async () => {
    await open();
    fireEvent.click(screen.getByText('New variable'));
    fill('accent', '');
    fireEvent.click(screen.getByText('Create'));
    expect(edits()).toEqual([]);
  });
});

describe('a column is a collection (VAR-218)', () => {
  it('offers only "Create Collection" in a file with no collections', async () => {
    await open(graph({ tokens: [], files: [] }));
    expect(screen.getByText('Create Collection')).toBeInTheDocument();
    expect(screen.queryByText('Create Token')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('asks for a name, and then creates the collection', async () => {
    await open(graph({ tokens: [], files: [] }));
    fireEvent.click(screen.getByText('Create Collection'));
    fireEvent.change(screen.getByPlaceholderText('Brand'), { target: { value: 'Primitives' } });
    fireEvent.click(screen.getByText('Create'));
    expect(edits()).toEqual([{ kind: 'createCollection', name: 'Primitives' }]);
  });

  it('does not create a collection without a name', async () => {
    await open(graph({ tokens: [], files: [] }));
    fireEvent.click(screen.getByText('Create Collection'));
    fireEvent.click(screen.getByText('Create'));
    expect(edits()).toEqual([]);
  });

  it('shows an empty collection as a column with one "Create Token", and a "Create Collection" after it', async () => {
    await open(graph({ tokens: [], files: ['Primitives'] }));
    expect(screen.getByText('/Primitives')).toBeInTheDocument();
    expect(screen.getAllByText('Create Token')).toHaveLength(1);
    expect(screen.getByText('Create Collection')).toBeInTheDocument();
  });

  it('puts a "Create Token" above and below the cards of a column', async () => {
    await open(graph({ files: ['Global'], tokens: [tok('--blue', '#1683ff')] }));
    expect(screen.getAllByText('Create Token')).toHaveLength(2);
  });

  it('creates the variable in the collection whose button was pressed', async () => {
    await open(graph({ files: ['Global', 'Tiers'], tokens: [{ ...tok('--blue', '#1683ff'), fileIndex: 0 }, { ...tok('--brand', 'var(--blue)', 1), file: 'Tiers', fileIndex: 1 }] }));
    fireEvent.click(screen.getByTitle('Create a token at the bottom of Tiers'));
    fireEvent.click(screen.getByText('Single variable'));                 // the menu of what to create, as in VS Code
    expect(screen.getByLabelText('Collection')).toHaveValue('Tiers');
    fireEvent.change(screen.getByPlaceholderText('colors/brand-accent'), { target: { value: 'accent' } });
    fireEvent.change(screen.getByPlaceholderText(/#1683ff, 16px/), { target: { value: '#ff00aa' } });
    fireEvent.click(screen.getByText('Create'));
    expect(edits()).toEqual([{ kind: 'create', name: 'accent', value: '#ff00aa', collection: 'Tiers' }]);
  });

  it('has no buttons to create anything outside Figma', async () => {
    Object.defineProperty(window, 'parent', { configurable: true, value: window });
    render(<App />);
    await fromMain({ type: 'graph', graph: graph() });
    expect(screen.queryByText('Create Token')).not.toBeInTheDocument();
    expect(screen.queryByText('Create Collection')).not.toBeInTheDocument();
  });
});
