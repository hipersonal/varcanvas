// An in-memory stand-in for the parts of the `figma` global this plugin uses.
//
// The main thread can only run inside Figma, which makes it hard to test.
// This fake lets the adapter, change detection and write-back be developed
// against tests. It is typed from @figma/plugin-typings: variables and
// collections `implement` the same `Pick`s of the real interfaces the plugin
// reads through (src/main/variables/api.ts), so a change in the typings is a
// compile error here, not a silent drift.
//
// What is a fact and what is a guess is marked. OBSERVED means it was checked
// against real Figma (see docs/undo-probe.md and docs/fake-gaps.md, 2026-10-19).
// ASSUMED stands for behaviour that has NOT been observed: do not build on it
// without checking it in a scratch file.

import type { CollectionShape, VariableShape, VariablesReader } from '../../src/main/variables/api';
import type { HostApi } from '../../src/main/router';
import type { WindowSize } from '../../src/shared/protocol';
import { readSnapshot } from '../../src/main/variables/readSnapshot';
import type { MainMessage } from '../../src/shared/protocol';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const isAlias = (v: unknown): v is VariableAlias =>
  typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'VARIABLE_ALIAS';

/** ASSUMED (see gaps): one entry may not exceed 100 kB, as the typings say; how it is counted is a guess. */
const PLUGIN_DATA_LIMIT = 100 * 1024;

// ── Variable ─────────────────────────────────────────────────────────────────

export class FakeVariable implements VariableShape {
  name: string;
  description = '';
  hiddenFromPublishing = false;
  /** Test-only: a variable that comes from a library (read-only). */
  remote = false;
  scopes: VariableScope[] = ['ALL_SCOPES'];
  readonly codeSyntax: { [platform in CodeSyntaxPlatform]?: string } = {};
  /** @internal */ values: Record<string, VariableValue> = {};

  constructor(
    private readonly store: FakeVariables,
    readonly id: string,
    name: string,
    readonly variableCollectionId: string,
    readonly resolvedType: VariableResolvedDataType,
  ) { this.name = name; }

  /** A copy each time, so code under test cannot change a value by mutating what it read. */
  get valuesByMode(): { [modeId: string]: VariableValue } { return clone(this.values); }

  setValueForMode(modeId: string, newValue: VariableValue): void {
    // OBSERVED: an alias that would close a cycle, or point at itself, does not throw. It is silently not applied.
    if (this.store.checkValue(this, modeId, newValue) === 'ignore') { return; }
    this.values[modeId] = clone(newValue);
  }

  setVariableCodeSyntax(platform: CodeSyntaxPlatform, value: string): void { this.codeSyntax[platform] = value; }

  /** @internal By namespace, then key. */ pluginData: Record<string, Record<string, string>> = {};
  // As in Figma: a key never set reads as the empty string, and setting '' removes it.
  getSharedPluginData(namespace: string, key: string): string { return this.pluginData[namespace]?.[key] ?? ''; }
  setSharedPluginData(namespace: string, key: string, value: string): void {
    const space = (this.pluginData[namespace] ??= {});
    if (value === '') { delete space[key]; } else { space[key] = value; }
  }
  /**
   * OBSERVED (the error a person reported): private plugin data throws in a plugin whose manifest has no `id`,
   * as a development plugin's has not. Not in the API slice the plugin uses (`VariableShape`), so it cannot be
   * reached by mistake; here to show why.
   */
  getPluginData(_key: string): string {
    throw new Error('in getPluginData: Cannot get private plugin data in a plugin without an ID. Make sure your plugin manifest has a valid "id" field.');
  }

  remove(): void { this.store.removeVariable(this.id); }
}

// ── Collection ───────────────────────────────────────────────────────────────

export class FakeCollection implements CollectionShape, Pick<VariableCollection, 'addMode' | 'removeMode' | 'renameMode' | 'remove'> {
  name: string;
  hiddenFromPublishing = false;
  readonly remote = false;
  /** @internal */ modeList: Array<{ modeId: string; name: string }> = [];
  /** @internal */ ids: string[] = [];
  defaultModeId = '';

  constructor(private readonly store: FakeVariables, readonly id: string, name: string) { this.name = name; }

  get modes() { return clone(this.modeList); }
  get variableIds() { return [...this.ids]; }

  /**
   * OBSERVED: a plan can limit a collection's modes ("Limited to 1 modes only"
   * on a free file); `maxModes` stands for that. ASSUMED: a new mode starts with
   * a copy of the default mode's value for every variable, and the first mode
   * created is the default.
   */
  addMode(name: string): string {
    if (this.modeList.length > 0 && this.modeList.length >= this.store.maxModes) {
      throw new Error(`in addMode: Limited to ${this.store.maxModes} modes only`);
    }
    const modeId = this.store.newModeId();
    const first = this.modeList.length === 0;
    this.modeList.push({ modeId, name });
    if (first) { this.defaultModeId = modeId; }
    for (const v of this.store.variablesOf(this.id)) {
      if (!first) { v.values[modeId] = clone(v.values[this.defaultModeId]); }
    }
    return modeId;
  }

  removeMode(modeId: string): void {
    this.modeList = this.modeList.filter(m => m.modeId !== modeId);
    for (const v of this.store.variablesOf(this.id)) { delete v.values[modeId]; }
    if (this.defaultModeId === modeId) { this.defaultModeId = this.modeList[0]?.modeId ?? ''; }
  }

  renameMode(modeId: string, newName: string): void {
    const mode = this.modeList.find(m => m.modeId === modeId);
    if (!mode) { throw new Error(`No mode ${modeId} in "${this.name}"`); }
    mode.name = newName;
  }

  remove(): void { this.store.removeCollection(this.id); }
}

// ── figma.variables ──────────────────────────────────────────────────────────

/** The async surface only: under `documentAccess: "dynamic-page"` the synchronous calls throw in real Figma. */
export class FakeVariables implements VariablesReader {
  private collections: FakeCollection[] = [];
  private variables: FakeVariable[] = [];
  /** OBSERVED: a deleted variable is gone from the local list but its handle is still readable by id. */
  private removed: FakeVariable[] = [];
  private n = 1000;
  /** How many modes a collection may have; the scratch file's plan allowed 1. */
  maxModes = Infinity;

  /** @internal */ newModeId(): string { return `${this.n}:${this.n++}`; }

  async getLocalVariableCollectionsAsync(): Promise<FakeCollection[]> { return [...this.collections]; }

  async getLocalVariablesAsync(type?: VariableResolvedDataType): Promise<FakeVariable[]> {
    return this.variables.filter(v => !type || v.resolvedType === type);
  }

  /** OBSERVED: still returns a variable that was deleted. Whether one exists is decided by the local list. */
  async getVariableByIdAsync(id: string): Promise<FakeVariable | null> {
    return this.variables.find(v => v.id === id) ?? this.removed.find(v => v.id === id) ?? null;
  }

  async getVariableCollectionByIdAsync(id: string): Promise<FakeCollection | null> {
    return this.collections.find(c => c.id === id) ?? null;
  }

  createVariableCollection(name: string): FakeCollection {
    const c = new FakeCollection(this, `VariableCollectionId:${this.n}:${this.n++}`, name);
    c.addMode('Mode 1');
    this.collections.push(c);
    return c;
  }

  createVariable(name: string, collection: { id: string }, type: VariableResolvedDataType): FakeVariable {
    const owner = this.collections.find(c => c.id === collection.id);
    if (!owner) { throw new Error(`No collection ${collection.id}`); }
    const v = new FakeVariable(this, `VariableID:${this.n}:${this.n++}`, name, owner.id, type);
    for (const m of owner.modeList) { v.values[m.modeId] = defaultValue(type); }
    owner.ids.push(v.id);
    this.variables.push(v);
    return v;
  }

  /** OBSERVED: does not reject for an id that does not exist; the failure comes when the alias is set. */
  async createVariableAliasByIdAsync(variableId: string): Promise<VariableAlias> {
    return { type: 'VARIABLE_ALIAS', id: variableId };
  }

  // ── Undo support: the file's variables as plain data ──────────────────────────

  /** @internal */ exportState(): string {
    return JSON.stringify({
      collections: this.collections.map(c => ({
        id: c.id, name: c.name, modes: c.modeList, defaultModeId: c.defaultModeId, ids: c.ids, hidden: c.hiddenFromPublishing,
      })),
      variables: this.variables.map(v => ({
        id: v.id, name: v.name, collection: v.variableCollectionId, type: v.resolvedType, values: v.values,
        scopes: v.scopes, description: v.description, hidden: v.hiddenFromPublishing, codeSyntax: v.codeSyntax,
        // ASSUMED, not in docs/undo-probe.md: plugin data is part of the file, so it undoes with the rest.
        pluginData: v.pluginData,
      })),
    });
  }

  /** Replace everything with a saved state. Handles from before are stale afterwards. @internal */
  importState(json: string): void {
    const s = JSON.parse(json) as ReturnType<typeof JSON.parse>;
    this.collections = []; this.variables = [];
    for (const c of s.collections) {
      const col = this.seedCollection({ id: c.id, name: c.name, modes: c.modes, defaultModeId: c.defaultModeId });
      col.hiddenFromPublishing = c.hidden;
    }
    for (const v of s.variables) {
      const out = this.seedVariable({ id: v.id, name: v.name, collectionId: v.collection, type: v.type, values: v.values, scopes: v.scopes, description: v.description });
      out.hiddenFromPublishing = v.hidden;
      Object.assign(out.codeSyntax, v.codeSyntax);
      out.pluginData = { ...(v.pluginData ?? {}) };
    }
    for (const c of this.collections) { c.ids = s.collections.find((x: { id: string }) => x.id === c.id).ids; }
  }

  // ── Test-only helpers: not part of the Plugin API ──────────────────────────

  /** Insert a collection with a known id, as read from a real file. @internal */
  seedCollection(c: { id: string; name: string; modes: Array<{ modeId: string; name: string }>; defaultModeId: string }): FakeCollection {
    const col = new FakeCollection(this, c.id, c.name);
    col.modeList = clone(c.modes);
    col.defaultModeId = c.defaultModeId;
    this.collections.push(col);
    return col;
  }

  /** Insert a variable with a known id and values, unchecked. @internal */
  seedVariable(v: {
    id: string; name: string; collectionId: string; type: VariableResolvedDataType;
    values: Record<string, VariableValue>; scopes?: VariableScope[]; description?: string;
  }): FakeVariable {
    const owner = this.collections.find(c => c.id === v.collectionId);
    if (!owner) { throw new Error(`No collection ${v.collectionId}`); }
    const out = new FakeVariable(this, v.id, v.name, owner.id, v.type);
    out.values = clone(v.values);
    if (v.scopes) { out.scopes = v.scopes; }
    if (v.description) { out.description = v.description; }
    owner.ids.push(out.id);
    this.variables.push(out);
    return out;
  }

  /** @internal */ variablesOf(collectionId: string): FakeVariable[] {
    return this.variables.filter(v => v.variableCollectionId === collectionId);
  }

  /**
   * What a write is checked against. OBSERVED in real Figma: a value of the
   * wrong type, an unknown mode, an alias to a variable that does not exist or
   * to one of another type, and a colour channel outside 0 to 1 all THROW; an
   * alias that would close a cycle, or point at its own variable, does NOT throw
   * and is silently not applied, so a write has to be read back to be trusted.
   * @internal
   */
  checkValue(v: FakeVariable, modeId: string, value: VariableValue): 'apply' | 'ignore' {
    const owner = this.collections.find(c => c.id === v.variableCollectionId)!;
    if (!owner.modeList.some(m => m.modeId === modeId)) { throw new Error(`in setValueForMode: mode with id ${modeId} not defined for variable`); }
    if (isAlias(value)) {
      const target = this.variables.find(t => t.id === value.id);
      if (!target) { throw new Error(`in setValueForMode: aliased variable with ID ${value.id} does not exist`); }
      if (target.resolvedType !== v.resolvedType) { throw new Error('in setValueForMode: Mismatched variable resolved type'); }
      return this.reaches(target, v.id) ? 'ignore' : 'apply';
    }
    const channel = (x: unknown) => typeof x === 'number' && x >= 0 && x <= 1;
    const ok = {
      COLOR: (x: unknown) => typeof x === 'object' && x !== null && channel((x as RGBA).r) && channel((x as RGBA).g) && channel((x as RGBA).b)
        && ((x as RGBA).a === undefined || channel((x as RGBA).a)),
      FLOAT: (x: unknown) => typeof x === 'number' && Number.isFinite(x),
      TIMING: (x: unknown) => typeof x === 'number' && Number.isFinite(x),
      STRING: (x: unknown) => typeof x === 'string',
      BOOLEAN: (x: unknown) => typeof x === 'boolean',
      EASING: (x: unknown) => typeof x === 'object' && x !== null && 'type' in x,
    }[v.resolvedType];
    if (!ok(value)) { throw new Error('in setValueForMode: Mismatched variable resolved type'); }
    return 'apply';
  }

  private reaches(from: FakeVariable, id: string, seen = new Set<string>()): boolean {
    if (from.id === id) { return true; }
    if (seen.has(from.id)) { return false; }
    seen.add(from.id);
    return Object.values(from.values).some(val => {
      if (!isAlias(val)) { return false; }
      const next = this.variables.find(t => t.id === val.id);
      return !!next && this.reaches(next, id, seen);
    });
  }

  /** OBSERVED: aliases that pointed at it are left dangling, still naming the deleted id. @internal */
  removeVariable(id: string): void {
    const v = this.variables.find(x => x.id === id);
    if (v) { this.removed.push(v); }
    this.variables = this.variables.filter(x => x.id !== id);
    const owner = v && this.collections.find(c => c.id === v.variableCollectionId);
    if (owner) { owner.ids = owner.ids.filter(x => x !== id); }
  }

  /** @internal */ removeCollection(id: string): void {
    this.removed.push(...this.variables.filter(v => v.variableCollectionId === id));
    this.variables = this.variables.filter(v => v.variableCollectionId !== id);
    this.collections = this.collections.filter(c => c.id !== id);
  }
}

function defaultValue(type: VariableResolvedDataType): VariableValue {
  switch (type) {
    case 'COLOR':   return { r: 0, g: 0, b: 0, a: 1 };
    case 'FLOAT':   return 0;
    case 'TIMING':  return 0;
    case 'STRING':  return '';
    case 'BOOLEAN': return false;
    case 'EASING':  return { type: 'LINEAR' };
  }
}

// ── The rest of the globals the plugin touches ──────────────────────────────

export class FakeRoot {
  name = 'Untitled';
  private shared = new Map<string, Map<string, string>>();

  setSharedPluginData(namespace: string, key: string, value: string): void {
    if (value.length > PLUGIN_DATA_LIMIT) { throw new Error('Plugin data entry exceeds 100 kB'); }
    const ns = this.shared.get(namespace) ?? new Map<string, string>();
    // From the typings: an empty value removes the key.
    if (value === '') { ns.delete(key); } else { ns.set(key, value); }
    this.shared.set(namespace, ns);
  }

  getSharedPluginData(namespace: string, key: string): string { return this.shared.get(namespace)?.get(key) ?? ''; }
  getSharedPluginDataKeys(namespace: string): string[] { return [...(this.shared.get(namespace)?.keys() ?? [])]; }
}

export class FakeUi {
  readonly posted: unknown[] = [];
  size: { width: number; height: number } | undefined;
  onmessage: ((message: unknown) => void) | undefined;
  postMessage(message: unknown): void { this.posted.push(clone(message)); }
  resize(width: number, height: number): void { this.size = { width, height }; }
  /** Play the UI sending the main thread a message. */
  receive(message: unknown): void { this.onmessage?.(clone(message)); }
}

export class FakeFigma {
  readonly root = new FakeRoot();
  readonly variables = new FakeVariables();
  readonly ui = new FakeUi();
  readonly editorType = 'figma' as const;
  closed = false;
  /** Every size the router asked the host to remember. */
  readonly savedSizes: WindowSize[] = [];
  /** What the plugin remembered of the preferences, as `clientStorage` would hold it. */
  savedPreferences: unknown;
  closePlugin(): void { this.closed = true; }

  // ── Time ─────────────────────────────────────────────────────────────────────
  // The plugin watches the file with `setInterval`. Here an interval only runs when a
  // test calls `tick()`, so no test waits on a clock.
  private readonly intervals = new Set<() => void>();
  every(_ms: number, fn: () => void): () => void { this.intervals.add(fn); return () => { this.intervals.delete(fn); }; }
  /** Run every running interval once, as the clock would. */
  tick(): void { for (const fn of [...this.intervals]) { fn(); } }
  /** How many intervals are running. */
  get watching(): number { return this.intervals.size; }

  // ── Undo ─────────────────────────────────────────────────────────────────────
  //
  // OBSERVED (docs/undo-probe.md): variable writes are on Figma's undo history;
  // `commitUndo()` closes a step; with nothing pending, `triggerUndo()` reverts
  // exactly one step (creates, deletes, renames and values all undo, and an undone
  // delete comes back with its ORIGINAL id, aliases to it working again). If
  // writes are pending (not committed), `triggerUndo()` reverts them TOGETHER
  // WITH the last committed step: it overshoots. So the plugin commits after every
  // action and never triggers an undo with anything pending. There is no redo in
  // the plugin API, and none here.
  private base = '';
  private committed: string[] = [];

  /** Test-only: the file as it was opened. Everything done after this can be undone. */
  markOpened(): void { this.base = this.variables.exportState(); this.committed = []; }

  commitUndo(): void {
    const now = this.variables.exportState();
    if ((this.committed.at(-1) ?? this.base) !== now) { this.committed.push(now); }
  }

  triggerUndo(): void {
    const now = this.variables.exportState();
    const last = this.committed.at(-1) ?? this.base;
    // Pending writes make the undo overshoot: they go with the last step too.
    if (now !== last && this.committed.length === 0) { this.variables.importState(this.base); return; }
    if (this.committed.length > 0) {
      this.committed.pop();
      this.variables.importState(this.committed.at(-1) ?? this.base);
    }
  }

  /** The `HostApi` the router is written against, backed by this fake. */
  hostApi(): HostApi {
    return {
      post: (message: MainMessage) => this.ui.postMessage(message),
      resize: (w, h) => this.ui.resize(w, h),
      saveSize: size => this.savedSizes.push(size),
      loadPreferences: async () => this.savedPreferences,
      savePreferences: preferences => { this.savedPreferences = preferences; },
      close: () => this.closePlugin(),
      fileName: () => this.root.name,
      editorType: () => this.editorType,
      readVariables: () => readSnapshot(this.variables),
      every: (ms, fn) => this.every(ms, fn),
      variables: this.variables,
      commitUndo: () => this.commitUndo(),
    };
  }
}
