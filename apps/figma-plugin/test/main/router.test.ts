import { describe, expect, it, vi } from 'vitest';
import { createRouter, WINDOW_LIMITS, type HostApi } from '../../src/main/router';
import { PROTOCOL_VERSION, type MainMessage } from '../../src/shared/protocol';
import { FakeFigma } from '../support/fakeFigma';
import { loadVarcanvasSubset } from '../support/fixtures';

// The main thread is written against a small interface so none of it needs Figma to run.
const send = (raw: unknown, host: HostApi, version: string) => createRouter(host, version).handle(raw);

const fakeHost = (over: Partial<HostApi> = {}): HostApi => ({
  post: vi.fn(), resize: vi.fn(), saveSize: vi.fn(), close: vi.fn(), loadPreferences: vi.fn(async () => undefined), savePreferences: vi.fn(),
  fileName: () => 'Design System', editorType: () => 'figma',
  readVariables: async () => ({ collections: [], variables: [] }),
  every: () => () => {},
  variables: new FakeFigma().variables, commitUndo: () => {},
  ...over,
});

describe('createRouter', () => {
  it('answers ready with the file and the plugin version', async () => {
    const host = fakeHost();
    await send({ type: 'ready', protocol: 1 }, host, '1.2.3');
    expect(host.post).toHaveBeenCalledWith({
      type: 'init', protocol: PROTOCOL_VERSION, pluginVersion: '1.2.3', fileName: 'Design System', editorType: 'figma',
    });
  });

  it('hands the remembered preferences over with init, keeping only what is usable', async () => {
    const host = fakeHost({ loadPreferences: async () => ({ maxZoom: 250, junk: true }) });
    await send({ type: 'ready', protocol: 1 }, host, 'v');
    expect(host.post).toHaveBeenCalledWith(expect.objectContaining({ type: 'init', preferences: { maxZoom: 250 } }));
    const bad = fakeHost({ loadPreferences: async () => ({ maxZoom: 'big' }) });
    await send({ type: 'ready', protocol: 1 }, bad, 'v');
    expect(bad.post).toHaveBeenCalledWith(expect.not.objectContaining({ preferences: expect.anything() }));
  });

  it('remembers the preferences it is sent', async () => {
    const host = fakeHost();
    await send({ type: 'savePreferences', preferences: { maxZoom: 300 } }, host, 'v');
    expect(host.savePreferences).toHaveBeenCalledWith({ maxZoom: 300 });
    await send({ type: 'savePreferences', preferences: { maxZoom: 'a lot' } }, host, 'v');
    expect(host.savePreferences).toHaveBeenCalledTimes(1);
  });

  it('resizes the window within limits, so a bad message cannot make it unusable', async () => {
    const host = fakeHost();
    await send({ type: 'resize', width: 900.4, height: 700 }, host, 'v');
    expect(host.resize).toHaveBeenLastCalledWith(900, 700);
    await send({ type: 'resize', width: 10, height: 1e6 }, host, 'v');
    expect(host.resize).toHaveBeenLastCalledWith(WINDOW_LIMITS.minWidth, WINDOW_LIMITS.maxHeight);
  });

  it('asks the host to remember the size it settled on, within the limits', async () => {
    const host = fakeHost();
    await send({ type: 'resize', width: 1000, height: 700 }, host, 'v');
    expect(host.saveSize).toHaveBeenLastCalledWith({ width: 1000, height: 700 });
    await send({ type: 'resize', width: 5, height: 5 }, host, 'v');
    expect(host.saveSize).toHaveBeenLastCalledWith({ width: WINDOW_LIMITS.minWidth, height: WINDOW_LIMITS.minHeight });
  });

  it('closes the plugin on request', async () => {
    const host = fakeHost();
    await send({ type: 'close' }, host, 'v');
    expect(host.close).toHaveBeenCalledOnce();
  });

  it('does nothing for a message it does not understand', async () => {
    const host = fakeHost();
    await send({ type: 'launch-missiles' }, host, 'v');
    await send(undefined, host, 'v');
    expect(host.post).not.toHaveBeenCalled();
    expect(host.resize).not.toHaveBeenCalled();
    expect(host.close).not.toHaveBeenCalled();
  });
});

describe('createRouter — the file\'s graph', () => {
  const posted = (host: HostApi) => (host.post as ReturnType<typeof vi.fn>).mock.calls.map(c => c[0] as MainMessage);

  it('follows the handshake with the graph of the file\'s variables', async () => {
    const figma = new FakeFigma(); loadVarcanvasSubset(figma);
    const host = { ...figma.hostApi(), post: vi.fn() };
    await send({ type: 'ready', protocol: 1 }, host, 'v');
    const [init, graph] = posted(host);
    expect(init.type).toBe('init');
    expect(graph.type).toBe('graph');
    if (graph.type !== 'graph') { return; }
    expect(graph.graph.tokens.length).toBeGreaterThan(40);
    expect(graph.graph.themes).toEqual(['light', 'dark']);
  });

  it('sends the graph of a file with no variables, which is a graph with nothing in it', async () => {
    const host = fakeHost();
    await send({ type: 'ready', protocol: 1 }, host, 'v');
    const [, graph] = posted(host);
    expect(graph).toMatchObject({ type: 'graph', graph: { tokens: [], collections: [] } });
  });

  it('says so when the variables cannot be read, and does not leave the UI waiting', async () => {
    const host = fakeHost({ readVariables: async () => { throw new Error('The file is read-only.'); } });
    await send({ type: 'ready', protocol: 1 }, host, 'v');
    expect(posted(host).at(-1)).toEqual({ type: 'readFailed', message: 'The file is read-only.' });
  });
});
