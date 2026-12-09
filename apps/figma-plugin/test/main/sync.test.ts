import { describe, expect, it, vi } from 'vitest';
import { createRouter } from '../../src/main/router';
import { createGraphSync, type SyncHost } from '../../src/main/sync';
import type { MainMessage } from '../../src/shared/protocol';
import type { VariableSnapshot } from '../../src/shared/variableSnapshot';
import { FakeFigma } from '../support/fakeFigma';
import { ID, loadVarcanvasSubset } from '../support/fixtures';

/** Let the reads the watch started finish. */
const settle = () => new Promise(r => setTimeout(r, 0));

const opened = () => { const f = new FakeFigma(); loadVarcanvasSubset(f); return f; };

/** A fake file with the watch running, and the messages the UI has had since. */
async function watching() {
  const f = opened();
  const posted: MainMessage[] = [];
  const host: SyncHost = { ...f.hostApi(), post: m => posted.push(m) };
  const sync = createGraphSync(host);
  await sync.start();
  const graphs = () => posted.filter((m): m is Extract<MainMessage, { type: 'graph' }> => m.type === 'graph');
  const tick = async () => { f.tick(); await settle(); };
  return { f, sync, posted, graphs, tick };
}

const tokenValue = (m: Extract<MainMessage, { type: 'graph' }>, name: string, theme?: string) =>
  m.graph.tokens.find(t => t.name === name && (theme === undefined || t.theme === theme))?.rawValue;

describe('the watch on the file', () => {
  it('sends the graph once when it starts, and nothing while the file stays as it is', async () => {
    const { graphs, tick } = await watching();
    expect(graphs()).toHaveLength(1);
    await tick(); await tick(); await tick();
    expect(graphs()).toHaveLength(1);
  });

  it('sends a new graph when a variable is changed outside the plugin', async () => {
    const { f, graphs, tick } = await watching();
    const before = tokenValue(graphs()[0], '--blue-500');
    (await f.variables.getVariableByIdAsync(ID.blue500))!.setValueForMode('60:0', { r: 0, g: 0, b: 1, a: 1 });
    await tick();
    expect(graphs()).toHaveLength(2);
    expect(tokenValue(graphs()[1], '--blue-500')).not.toBe(before);
  });

  it('notices a rename, a new alias target and a delete', async () => {
    const { f, graphs, tick } = await watching();
    (await f.variables.getVariableByIdAsync(ID.blue500))!.name = 'blue-main';
    await tick();
    expect(graphs().at(-1)!.graph.tokens.some(t => t.name === '--blue-main')).toBe(true);

    (await f.variables.getVariableByIdAsync(ID.actionPrimary))!.setValueForMode(ID.light, { type: 'VARIABLE_ALIAS', id: ID.canvas });
    await tick();
    expect(graphs()).toHaveLength(3);

    (await f.variables.getVariableByIdAsync(ID.blue500))!.remove();
    await tick();
    expect(graphs().at(-1)!.graph.tokens.some(t => t.name === '--blue-main')).toBe(false);
  });

  it('follows an undo made in Figma, which raises no event of its own', async () => {
    const { f, graphs, tick } = await watching();
    const original = tokenValue(graphs()[0], '--blue-500');
    (await f.variables.getVariableByIdAsync(ID.blue500))!.setValueForMode('60:0', { r: 0, g: 0, b: 1, a: 1 });
    f.commitUndo();
    await tick();
    f.triggerUndo();
    await tick();
    expect(tokenValue(graphs().at(-1)!, '--blue-500')).toBe(original);
  });

  it('drops a collection that is deleted from under it, and the cards that were in it', async () => {
    const { f, graphs, tick } = await watching();
    expect(graphs()[0].graph.files).toContain('Global');
    (await f.variables.getVariableCollectionByIdAsync(ID.global))!.remove();
    await tick();
    expect(graphs().at(-1)!.graph.files).not.toContain('Global');
  });

  it('does not start a second watch when the UI asks again', async () => {
    const f = opened();
    const posted: MainMessage[] = [];
    const router = createRouter({ ...f.hostApi(), post: m => posted.push(m) }, 'v');
    await router.handle({ type: 'ready', protocol: 1 });
    await router.handle({ type: 'ready', protocol: 1 });
    expect(f.watching).toBe(1);
    // …and the UI that reloaded was sent the graph again, since it has none.
    expect(posted.filter(m => m.type === 'graph')).toHaveLength(2);
  });

  it('stops when the plugin closes', async () => {
    const f = opened();
    const router = createRouter(f.hostApi(), 'v');
    await router.handle({ type: 'ready', protocol: 1 });
    expect(f.watching).toBe(1);
    await router.handle({ type: 'close' });
    expect(f.watching).toBe(0);
    expect(f.closed).toBe(true);
  });
});

describe('the plugin\'s own writes are not echoed', () => {
  it('a graph published after a write is not sent again by the next poll', async () => {
    const { f, sync, graphs, tick } = await watching();
    (await f.variables.getVariableByIdAsync(ID.blue500))!.setValueForMode('60:0', { r: 0, g: 0, b: 1, a: 1 });
    await sync.publish();
    expect(graphs()).toHaveLength(2);
    await tick(); await tick();
    expect(graphs()).toHaveLength(2);
  });

  it('a change made in Figma after that is still noticed', async () => {
    const { f, sync, graphs, tick } = await watching();
    (await f.variables.getVariableByIdAsync(ID.blue500))!.setValueForMode('60:0', { r: 0, g: 0, b: 1, a: 1 });
    await sync.publish();
    (await f.variables.getVariableByIdAsync(ID.blue500))!.setValueForMode('60:0', { r: 1, g: 0, b: 0, a: 1 });
    await tick();
    expect(graphs()).toHaveLength(3);
  });

  it('a publish sends the graph even when nothing changed, since the UI may have been waiting for it', async () => {
    const { sync, graphs } = await watching();
    await sync.publish();
    expect(graphs()).toHaveLength(2);
  });
});

describe('reads that go wrong or take their time', () => {
  const snapshot: VariableSnapshot = { collections: [], variables: [] };

  function scripted() {
    const posted: MainMessage[] = [];
    const reads: Array<(s: VariableSnapshot | Error) => void> = [];
    const every = vi.fn((_ms: number, _fn: () => void) => () => {});
    const host: SyncHost = {
      post: m => posted.push(m),
      readVariables: () => new Promise((resolve, reject) => reads.push(r => (r instanceof Error ? reject(r) : resolve(r)))),
      every,
    };
    return { posted, reads, host, every, poll: () => every.mock.calls[0][1]() };
  }

  it('does not pile reads up while one is still running', async () => {
    const { host, reads, poll } = scripted();
    const sync = createGraphSync(host);
    const started = sync.start();
    reads[0](snapshot); await started;
    poll(); poll(); poll();
    expect(reads).toHaveLength(2);       // the first and one poll; the others were turned away
    reads[1](snapshot); await settle();
  });

  it('still runs a publish that is asked for while a poll is reading', async () => {
    const { host, reads, posted, poll } = scripted();
    const sync = createGraphSync(host);
    const started = sync.start(); reads[0](snapshot); await started;
    poll();                              // a poll is reading
    const published = sync.publish();    // the plugin has just written
    reads[1](snapshot); await settle();
    reads[2](snapshot); await published;
    expect(posted.filter(m => m.type === 'graph').length).toBeGreaterThanOrEqual(2);
  });

  it('says so once when reading fails, however many polls it keeps failing for', async () => {
    const { host, reads, posted, poll } = scripted();
    const sync = createGraphSync(host);
    const started = sync.start(); reads[0](snapshot); await started;
    for (let i = 1; i <= 3; i++) { poll(); reads[i](new Error('The file is gone.')); await settle(); }
    expect(posted.filter(m => m.type === 'readFailed')).toEqual([{ type: 'readFailed', message: 'The file is gone.' }]);
  });

  it('sends the graph again once reading works, even though the file is as it was', async () => {
    const { host, reads, posted, poll } = scripted();
    const sync = createGraphSync(host);
    const started = sync.start(); reads[0](snapshot); await started;
    poll(); reads[1](new Error('Busy.')); await settle();
    poll(); reads[2](snapshot); await settle();
    expect(posted.map(m => m.type)).toEqual(['graph', 'readFailed', 'graph']);
  });

  it('answers a publish with the failure every time it is asked', async () => {
    const { host, reads, posted } = scripted();
    const sync = createGraphSync(host);
    const first = sync.publish(); reads[0](new Error('No.')); await first;
    const second = sync.publish(); reads[1](new Error('No.')); await second;
    expect(posted.filter(m => m.type === 'readFailed')).toHaveLength(2);
  });
});

describe('edits through the router', () => {
  async function plugin() {
    const f = opened();
    const router = createRouter(f.hostApi(), 'v');
    await router.handle({ type: 'ready', protocol: 1 });
    const seen = () => f.ui.posted as MainMessage[];
    const graphs = () => seen().filter((m): m is Extract<MainMessage, { type: 'graph' }> => m.type === 'graph');
    const tick = async () => { f.tick(); await settle(); };
    return { f, router, seen, graphs, tick };
  }

  it('makes the edit, and answers with the graph that now matches the file', async () => {
    const { f, router, graphs, seen } = await plugin();
    await router.handle({ type: 'edit', edit: { kind: 'value', name: '--blue-500', value: '#ff0000' } });
    expect(tokenValue(graphs().at(-1)!, '--blue-500')).toBe('#ff0000');
    expect(seen().some(m => m.type === 'editFailed')).toBe(false);
    expect(((await f.variables.getVariableByIdAsync(ID.blue500))!.valuesByMode['60:0'] as RGBA).r).toBe(1);
  });

  it('does not echo it: the poll that follows has nothing new to say', async () => {
    const { router, graphs, tick } = await plugin();
    await router.handle({ type: 'edit', edit: { kind: 'value', name: '--blue-500', value: '#ff0000' } });
    const count = graphs().length;
    await tick(); await tick();
    expect(graphs()).toHaveLength(count);
  });

  it('says why when it cannot, leaves the file alone, and sends no graph that differs', async () => {
    const { router, seen, graphs } = await plugin();
    const before = tokenValue(graphs()[0], '--blue-500');
    await router.handle({ type: 'edit', edit: { kind: 'value', name: '--blue-500', value: 'blueish' } });
    expect(seen().filter(m => m.type === 'editFailed')).toHaveLength(1);
    expect(tokenValue(graphs().at(-1)!, '--blue-500')).toBe(before);
  });

  it('makes edits in the order they came, each reading the file as the last left it', async () => {
    const { router, graphs } = await plugin();
    await Promise.all([
      router.handle({ type: 'edit', edit: { kind: 'rename', name: '--blue-500', newName: '--blue-main' } }),
      router.handle({ type: 'edit', edit: { kind: 'value', name: '--blue-main', value: '#00ff00' } }),
    ]);
    expect(tokenValue(graphs().at(-1)!, '--blue-main')).toBe('#00ff00');
  });

  it('holds the poll back while an edit is being made, so a half-made edit is never shown', async () => {
    const { f, router, graphs } = await plugin();
    const done = router.handle({ type: 'edit', edit: { kind: 'duplicate', name: '--tokenator-semantic-surface-action-primary' } });
    f.tick();                       // the clock fires while the edit is in flight
    await done; await settle();
    const names = graphs().map(g => g.graph.tokens.some(t => /action-primary-copy/.test(t.name)));
    // Every graph sent after the edit began already has the copy; none was sent without it.
    expect(names.slice(1).every(Boolean)).toBe(true);
  });

  it('refuses a message that is not an edit', async () => {
    const { router, seen } = await plugin();
    const before = seen().length;
    await router.handle({ type: 'edit', edit: { kind: 'burn', names: [] } });
    expect(seen()).toHaveLength(before);
  });
});
