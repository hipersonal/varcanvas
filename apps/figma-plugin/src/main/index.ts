// The plugin's entry point in Figma's sandbox. Opens the UI and hands every
// message to the router; the logic lives in router.ts so it can be tested.

import { COMMANDS, WINDOW_DEFAULT, initialWindowSize, type PluginPreferences, type WindowSize } from '../shared/protocol';
import { createRouter, type HostApi } from './router';
import { asReader, asWriter } from './variables/api';
import { readSnapshot } from './variables/readSnapshot';

/** Where the window's size is kept: per user, on this machine, no permission needed. */
const SIZE_KEY = 'windowSize';
/**
 * Where the preferences are kept: the same place, for the same reason. The key is from when they were
 * called settings, and stays, so what people have already chosen is still found.
 */
const PREFERENCES_KEY = 'settings';
/** A drag asks for a new size many times a second; only where it settles is written. */
const SAVE_AFTER_MS = 250;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

const host: HostApi = {
  post:       message => figma.ui.postMessage(message),
  resize:     (width, height) => figma.ui.resize(width, height),
  saveSize:   (size: WindowSize) => {
    if (saveTimer !== undefined) { clearTimeout(saveTimer); }
    saveTimer = setTimeout(() => { void figma.clientStorage.setAsync(SIZE_KEY, size); }, SAVE_AFTER_MS);
  },
  loadPreferences: async () => {
    try { return await figma.clientStorage.getAsync(PREFERENCES_KEY); } catch { return undefined; }   // storage unavailable: the defaults
  },
  savePreferences: (preferences: PluginPreferences) => { void figma.clientStorage.setAsync(PREFERENCES_KEY, preferences); },
  close:      () => figma.closePlugin(),
  fileName:   () => figma.root.name,
  editorType: () => figma.editorType,
  readVariables: () => readSnapshot(asReader(figma.variables)),
  variables:  asWriter(figma.variables),
  commitUndo: () => figma.commitUndo(),
  every: (ms, fn) => { const id = setInterval(fn, ms); return () => clearInterval(id); },
};

async function start(): Promise<void> {
  let size = { ...WINDOW_DEFAULT };
  try {
    // "Reset window size" forgets the remembered size, so the next run opens at the default as well.
    if (figma.command === COMMANDS.resetSize) { await figma.clientStorage.deleteAsync(SIZE_KEY); }
    size = initialWindowSize(figma.command, await figma.clientStorage.getAsync(SIZE_KEY));
  } catch { /* storage unavailable: the default size */ }
  // `__html__` is the contents of the manifest's `ui` file, supplied by Figma.
  figma.showUI(__html__, { ...size, themeColors: true, title: 'var(anvas' });
  const router = createRouter(host, __PLUGIN_VERSION__);
  figma.ui.onmessage = (raw: unknown) => { void router.handle(raw); };
}

void start();
