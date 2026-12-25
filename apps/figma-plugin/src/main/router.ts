// What the main thread does with a message from the UI.
//
// Written against a small interface rather than the `figma` global, so it can
// be tested without Figma. `index.ts` is the only file that touches the real API.

import {
  PROTOCOL_VERSION, WINDOW_LIMITS, clampWindowSize, isUiMessage, restorePreferences,
  type Edit, type MainMessage, type PluginPreferences, type WindowSize,
} from '../shared/protocol';
import type { VariableSnapshot } from '../shared/variableSnapshot';
import { snapshotToGraph } from '../shared/variablesToGraph';
import { editCopy } from '../shared/editCopy';
import { createGraphSync, type GraphSync } from './sync';
import type { VariablesWriter } from './variables/api';
import { applyEdit } from './variables/write';

export interface HostApi {
  post(message: MainMessage): void;
  resize(width: number, height: number): void;
  /** Remember the size the window was left at, for next time. The host decides when to write it. */
  saveSize(size: WindowSize): void;
  /** The preferences as last remembered (anything can be in storage: see `restorePreferences`). */
  loadPreferences(): Promise<unknown>;
  /** Remember the preferences, for this user, for next time. */
  savePreferences(preferences: PluginPreferences): void;
  close(): void;
  fileName(): string;
  editorType(): string;
  /** The file's variables as plain data (async: the synchronous API throws under dynamic-page access). */
  readVariables(): Promise<VariableSnapshot>;
  /** Run `fn` every `ms` milliseconds; the returned function stops it. */
  every(ms: number, fn: () => void): () => void;
  /** The file's variables, for the edits made on the canvas to write to. */
  variables: VariablesWriter;
  /** Close the undo step the writes since the last one make (`figma.commitUndo`). */
  commitUndo(): void;
}

/** The limits the window may be resized within; they live in the protocol so the UI keeps to the same ones. */
export { WINDOW_LIMITS };

export interface Router {
  handle(raw: unknown): Promise<void>;
  /** Stop watching the file. */
  stop(): void;
  /** What keeps the canvas in step with the file; write-back publishes through it. */
  readonly sync: GraphSync;
}

/** What the main thread does with the messages it gets, and the watch on the file it starts. */
export function createRouter(host: HostApi, pluginVersion: string): Router {
  const sync = createGraphSync(host);
  // Edits are made one at a time, in the order they were made: each reads the file as the last left it.
  let edits: Promise<unknown> = Promise.resolve();

  /** Make an edit, and say why not if it cannot be made. The graph that follows is the file as it now is. */
  async function edit(change: Edit): Promise<void> {
    await sync.during(async () => {
      try {
        const snapshot = await host.readVariables();
        const result = await applyEdit(change, {
          variables: host.variables, snapshot, adapted: snapshotToGraph(snapshot), commitUndo: () => host.commitUndo(),
        });
        if (!result.ok) { host.post({ type: 'editFailed', message: result.message }); }
      } catch (err) {
        // Not a refusal: something that should not happen. The person still gets an answer.
        host.post({ type: 'editFailed', message: editCopy.figmaRefused(err instanceof Error ? err.message : String(err)) });
      }
    });
  }

  async function handle(raw: unknown): Promise<void> {
    if (!isUiMessage(raw)) { return; }
    switch (raw.type) {
      case 'ready': {
        const preferences = restorePreferences(await host.loadPreferences());
        host.post({
          type: 'init', protocol: PROTOCOL_VERSION, pluginVersion,
          fileName: host.fileName(), editorType: host.editorType(),
          ...(Object.keys(preferences).length > 0 ? { preferences } : {}),
        });
        // The graph, and from then on every change to it. Asking again (the UI reloaded) sends it again.
        await sync.start();
        return;
      }
      case 'savePreferences':
        host.savePreferences(raw.preferences);
        return;
      case 'resize': {
        const size = clampWindowSize(raw.width, raw.height);
        host.resize(size.width, size.height);
        host.saveSize(size);
        return;
      }
      case 'edit':
        edits = edits.then(() => edit(raw.edit), () => edit(raw.edit));
        await edits;
        return;
      case 'close':
        sync.stop();
        host.close();
        return;
    }
  }

  return { handle, stop: sync.stop, sync };
}
