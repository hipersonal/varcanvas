// Keeping the canvas in step with the file (VAR-209).
//
// The Plugin API has no event for a variable changing: `documentchange` never
// fires for a variable write or for an undo of one (docs/undo-probe.md). So the
// plugin polls: it reads the variables, takes their fingerprint, and sends the UI
// a new graph only when the fingerprint is not the one it last sent.
//
// That fingerprint is also what keeps the plugin from echoing itself. After the
// plugin writes a variable (VAR-210) it calls `publish()`, which reads the file
// back, sends the graph and remembers its fingerprint; the next poll finds nothing
// new and says nothing. A change made in Figma's own panel, or an undo, has not been
// published, so the next poll sends it.
//
// Written against the narrow part of the host it needs, so it runs in tests without Figma.

import { GENERATOR_KINDS, type GeneratorRecord, type MainMessage } from '../shared/protocol';
import { fingerprintSnapshot, type VariableSnapshot } from '../shared/variableSnapshot';
import { snapshotToGraph } from '../shared/variablesToGraph';

/** How often the file is looked at. A read takes every variable, so this is a balance: a change shows within about two seconds. */
export const POLL_MS = 1500;

export interface SyncHost {
  post(message: MainMessage): void;
  readVariables(): Promise<VariableSnapshot>;
  /** Run `fn` every `ms`; the returned function stops it. */
  every(ms: number, fn: () => void): () => void;
}

export interface GraphSync {
  /** Send the graph now, whether or not it has changed. After the plugin's own write, and for the first one. */
  publish(): Promise<void>;
  /** Publish, then keep watching. Starting again does not start a second watch. */
  start(): Promise<void>;
  /**
   * Run `work` (a write that takes several steps) with the watch held back, so a half-made
   * edit is never sent to the UI, then publish what it made.
   */
  during(work: () => Promise<void>): Promise<void>;
  stop(): void;
}

const why = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** How each generated variable was made, by its CSS name; undefined when none was. A record that does not read is left out. */
export function generatorsOf(snapshot: VariableSnapshot, nameById: Record<string, string>): Record<string, GeneratorRecord> | undefined {
  const out: Record<string, GeneratorRecord> = {};
  for (const v of snapshot.variables) {
    const name = nameById[v.id];
    if (!v.generator || !name) { continue; }
    try {
      const record: unknown = JSON.parse(v.generator);
      if (typeof record === 'object' && record !== null && GENERATOR_KINDS.some(k => k === (record as { kind?: unknown }).kind)) {
        out[name] = record as GeneratorRecord;
      }
    } catch { /* not ours, or damaged: as if it had none */ }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function createGraphSync(host: SyncHost): GraphSync {
  let lastSent: string | undefined;
  let failing = false;
  let reading = false;
  let again = false;       // a publish asked for a read while one was already running
  let held = 0;            // writes in progress: the watch waits for them
  let stopWatching: (() => void) | undefined;

  async function read(force: boolean): Promise<void> {
    if (held > 0 && !force) { return; }
    // One read at a time: a slow file must not pile reads up. A publish still gets its turn.
    if (reading) { again = again || force; return; }
    reading = true;
    try {
      const snapshot = await host.readVariables();
      const print = fingerprintSnapshot(snapshot);
      if (!force && !failing && print === lastSent) { return; }
      const { graph, index } = snapshotToGraph(snapshot);
      lastSent = print;
      failing = false;
      const generators = generatorsOf(snapshot, index.nameById);
      host.post({ type: 'graph', graph, ...(generators ? { generators } : {}) });
    } catch (err) {
      // Tell the person once, not on every poll while it stays broken; a publish always answers.
      if (force || !failing) { host.post({ type: 'readFailed', message: why(err) }); }
      failing = true;
    } finally {
      reading = false;
      if (again) { again = false; await read(true); }
    }
  }

  const publish = () => read(true);

  return {
    publish,
    async start() {
      await publish();
      stopWatching ??= host.every(POLL_MS, () => { void read(false); });
    },
    async during(work) {
      held++;
      try { await work(); } finally { held--; }
      await publish();
    },
    stop() { stopWatching?.(); stopWatching = undefined; },
  };
}
