// The Preferences panel in the plugin: Maximum zoom, remembered per user through the main thread.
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
const init = (preferences?: unknown) => ({
  type: 'init', protocol: 1, pluginVersion: 'v', fileName: 'DS', editorType: 'figma', ...(preferences ? { preferences } : {}),
});
const saved = () => sent.mock.calls.map(c => (c[0] as { pluginMessage: { type: string; preferences?: unknown } }).pluginMessage)
  .filter(m => m.type === 'savePreferences').map(m => m.preferences);
const field = () => screen.getByRole('spinbutton', { name: 'Maximum zoom in percent' }) as HTMLInputElement;

describe('Preferences in the plugin', () => {
  it('opens from the header, and offers Maximum zoom at 100% by default', () => {
    render(<App />);
    fireEvent.click(screen.getByTitle('Preferences'));
    expect(screen.getByText('Maximum zoom')).toBeInTheDocument();
    expect(field().value).toBe('100');
  });

  it('has no preference that the plugin has nothing for', () => {
    render(<App />);
    fireEvent.click(screen.getByTitle('Preferences'));
    expect(screen.queryByText('Horizontal drag snap distance')).not.toBeInTheDocument();
    expect(screen.queryByText('Group variants into one card')).not.toBeInTheDocument();
  });

  it('asks the main thread to remember a change, brought inside the limits', () => {
    render(<App />);
    fireEvent.click(screen.getByTitle('Preferences'));
    fireEvent.change(field(), { target: { value: '250' } });
    expect(saved()).toEqual([{ maxZoom: 250 }]);
    fireEvent.change(field(), { target: { value: '9000' } });
    fireEvent.blur(field());
    expect(field().value).toBe('400');
    expect(saved().at(-1)).toEqual({ maxZoom: 400 });
  });

  it('opens at the maximum zoom the main thread remembered', async () => {
    render(<App />);
    await fromMain(init({ maxZoom: 300 }));
    fireEvent.click(screen.getByTitle('Preferences'));
    expect(field().value).toBe('300');
    // Being told what was remembered is not a change to remember.
    expect(saved()).toEqual([]);
  });

  it('ignores a remembered value that is out of range', async () => {
    render(<App />);
    await fromMain(init({ maxZoom: 5000 }));
    fireEvent.click(screen.getByTitle('Preferences'));
    expect(field().value).toBe('400');
  });
});
