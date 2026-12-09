// The Settings panel in the plugin: Maximum zoom, remembered per user through the main thread.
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
const init = (settings?: unknown) => ({
  type: 'init', protocol: 1, pluginVersion: 'v', fileName: 'DS', editorType: 'figma', ...(settings ? { settings } : {}),
});
const saved = () => sent.mock.calls.map(c => (c[0] as { pluginMessage: { type: string; settings?: unknown } }).pluginMessage)
  .filter(m => m.type === 'saveSettings').map(m => m.settings);
const field = () => screen.getByRole('spinbutton', { name: 'Maximum zoom in percent' }) as HTMLInputElement;

describe('Settings in the plugin', () => {
  it('opens from the header, and offers Maximum zoom at 100% by default', () => {
    render(<App />);
    fireEvent.click(screen.getByTitle('Settings'));
    expect(screen.getByText('Maximum zoom')).toBeInTheDocument();
    expect(field().value).toBe('100');
  });

  it('has no setting that the plugin has nothing for', () => {
    render(<App />);
    fireEvent.click(screen.getByTitle('Settings'));
    expect(screen.queryByText('Horizontal drag snap distance')).not.toBeInTheDocument();
    expect(screen.queryByText('Group variants into one card')).not.toBeInTheDocument();
  });

  it('asks the main thread to remember a change, brought inside the limits', () => {
    render(<App />);
    fireEvent.click(screen.getByTitle('Settings'));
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
    fireEvent.click(screen.getByTitle('Settings'));
    expect(field().value).toBe('300');
    // Being told what was remembered is not a change to remember.
    expect(saved()).toEqual([]);
  });

  it('ignores a remembered value that is out of range', async () => {
    render(<App />);
    await fromMain(init({ maxZoom: 5000 }));
    fireEvent.click(screen.getByTitle('Settings'));
    expect(field().value).toBe('400');
  });
});
