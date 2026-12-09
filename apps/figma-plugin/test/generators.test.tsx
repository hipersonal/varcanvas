// The generators in the plugin (VAR-46, VAR-183): what + offers besides a single variable, and a set's
// "Regenerate", sent to the main thread as edits.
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
const tok = (name: string, rawValue: string, dtcgType = 'color', extra: Record<string, unknown> = {}) => ({
  name, rawValue, level: 0, type: dtcgType === 'color' ? 'color' : 'spacing', file: 'Global', dtcgType,
  refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]), ...extra,
});
const set = (prefix: string, members: ReturnType<typeof tok>[], extra: Record<string, unknown> = {}) => ({
  id: prefix, prefix, label: prefix.replace(/^--/, ''), tokens: members, type: 'color', level: 0, file: 'Global', ...extra,
});
const edits = () => sent.mock.calls.map(c => (c[0] as { pluginMessage: { type: string; edit?: Record<string, unknown> } }).pluginMessage)
  .filter(m => m.type === 'edit').map(m => m.edit!);

const blues = [tok('--blue-100', '#dce8ff'), tok('--blue-500', '#1683ff'), tok('--blue-900', '#001f5c')];
const spaces = [tok('--space-1', '4px', 'dimension'), tok('--space-2', '8px', 'dimension'), tok('--space-3', '16px', 'dimension')];
const graph = (over: Record<string, unknown> = {}) => ({
  tokens: [tok('--brand', '#1683ff'), ...blues, ...spaces],
  collections: [set('--blue', blues), set('--space', spaces, { type: 'spacing' })],
  files: ['Global'], tiers: {}, tflowCollections: [], ...over,
});

async function open(g = graph(), generators?: Record<string, unknown>) {
  render(<App />);
  await fromMain({ type: 'graph', graph: g, ...(generators ? { generators } : {}) });
}
const fromPlus = (item: string) => { fireEvent.click(screen.getByTitle('Add token')); fireEvent.click(screen.getByText(item)); };
const rightClickSet = (id: string) => fireEvent.contextMenu(document.querySelector(`.react-flow__node[data-id="${id}"]`)!);

describe('Generate Colour Shades', () => {
  it('makes a set: each step with its colour, and what made it', async () => {
    await open();
    fromPlus('Generate Colour Shades');
    fireEvent.change(screen.getByPlaceholderText('color-brand'), { target: { value: 'shade-brand' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    const [made] = edits();
    expect(made).toMatchObject({ kind: 'createSet', prefix: 'shade-brand', generator: { kind: 'shades', seedColour: expect.any(String) } });
    expect(made.collection).toBeUndefined();
    const steps = made.steps as Array<{ step: number; value: string }>;
    expect(steps.length).toBe(10);
    expect(steps.every(s => /^#[0-9A-F]{6}([0-9A-F]{2})?$/i.test(s.value))).toBe(true);
  });

  it('makes it in the column whose button was pressed', async () => {
    await open();
    fireEvent.click(screen.getByTitle('Create a token at the top of Global'));
    expect(screen.getByText('Create in Global')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Generate Colour Shades'));
    fireEvent.change(screen.getByPlaceholderText('color-brand'), { target: { value: 'veil' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(edits()[0]).toMatchObject({ kind: 'createSet', prefix: 'veil', collection: 'Global' });
  });
});

describe('Regenerate, from a set’s card', () => {
  it('offers to make a colour set again, and sends its steps for the set', async () => {
    await open();
    rightClickSet('--blue');
    fireEvent.click(screen.getByText('Regenerate shades (3 variables)'));
    expect(screen.getByText('Regenerate Shades Set')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    const [made] = edits();
    expect(made).toMatchObject({ kind: 'regenerateSet', prefix: '--blue', generator: { kind: 'shades' } });
    expect((made.steps as unknown[]).length).toBe(3);         // the set's own count, as it opens
    expect(made.theme).toBeUndefined();
  });

  it('opens on what made the set, when that was kept', async () => {
    const saved = { kind: 'shades', seedColour: '#FF0000', params: { steps: 3, stepNames: [100, 500, 900], seedStep: 500, spacing: 0.5, curve: 'linear' } };
    await open(graph(), { '--blue-100': saved, '--blue-500': saved, '--blue-900': saved });
    rightClickSet('--blue');
    fireEvent.click(screen.getByText('Regenerate shades (3 variables)'));
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect(edits()[0]).toMatchObject({ generator: { seedColour: '#FF0000' } });
  });

  it('makes a themed card’s mode again, and only that', async () => {
    const dark = blues.map(t => ({ ...t, theme: 'dark' }));
    await open(graph({ themes: ['light', 'dark'], defaultTheme: 'light', collections: [set('--blue', blues), set('--blue@dark', dark, { prefix: '--blue', theme: 'dark', scopeLabel: 'dark' })] }));
    rightClickSet('--blue@dark');
    fireEvent.click(screen.getByText('Regenerate shades (3 variables)'));
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect(edits()[0]).toMatchObject({ kind: 'regenerateSet', prefix: '--blue', theme: 'dark' });
  });

  it('offers to make a spacing set again', async () => {
    await open();
    rightClickSet('--space');
    fireEvent.click(screen.getByText('Regenerate spacing set (3 variables)'));
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect(edits()[0]).toMatchObject({ kind: 'regenerateSet', prefix: '--space', generator: { kind: 'spacing' } });
  });
});

describe('Generate Spacing Set', () => {
  it('offers px alone, as a Figma number has no unit, and sends plain numbers', async () => {
    await open();
    fromPlus('Generate Spacing Set');
    expect(screen.queryByText('Unit')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('space-brand'), { target: { value: 'gap' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    const [made] = edits();
    expect(made).toMatchObject({ kind: 'createSet', prefix: 'gap', generator: { kind: 'spacing' } });
    expect((made.steps as Array<{ value: string }>).every(s => /^\d+(\.\d+)?$/.test(s.value))).toBe(true);
  });
});

describe('Colour modifier', () => {
  it('sends the recipe, for the main thread to work out in each mode', async () => {
    await open();
    fireEvent.click(screen.getByTitle('Create a token at the top of Global'));
    fireEvent.click(screen.getByText('Colour modifier'));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'brand subtle' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    const [made] = edits();
    expect(made).toMatchObject({ kind: 'createModifier', name: '--brand-subtle', collection: 'Global' });
    expect(made.modifier).toMatch(/^rgb\(from var\(--[\w-]+\) r g b \/ 50%\)$/);
  });

  it('does not promise, in Figma, that the colour follows its source by itself', async () => {
    await open();
    fireEvent.click(screen.getByTitle('Add token'));
    expect(screen.queryByText(/follows the source/)).not.toBeInTheDocument();
  });
});
