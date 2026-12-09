// Applying an edit made on the canvas to the file's variables (VAR-210).
//
// Written against `VariablesWriter` and a fresh snapshot, so it runs against the
// fake `figma` API in tests. The rules are the ones the undo probe found
// (docs/undo-probe.md):
//
//   - an edit is checked BEFORE anything is written, so a refusal leaves the file
//     untouched; the few things only Figma can judge are caught and rolled back;
//   - every write is read back, because an alias that would close a loop is
//     silently not applied rather than refused;
//   - an edit is one undo step: one `commitUndo()` at its end, none on failure;
//   - a variable exists if the local list says so, not if it can be fetched by id.

import { applyColorModifier, parseColorModifier } from '@varcanvas/token-model/lib/colorModifier';
import { planShadeRegeneration, readExistingShades } from '@varcanvas/token-model/lib/shadeRegen';
import type { Edit, GeneratorRecord, RemapType } from '../../shared/protocol';
import { editCopy } from '../../shared/editCopy';
import { leafOf, variablePath } from '../../shared/cssName';
import { GENERATOR_KEY, PLUGIN_DATA_NAMESPACE, isAlias, type SnapCollection, type SnapValue, type SnapVariable, type VariableSnapshot } from '../../shared/variableSnapshot';
import { aliasTarget, explicitType, inferType, mapLiteral, parseValue } from '../../shared/variableValues';
import type { AdaptedGraph } from '../../shared/variablesToGraph';
import type { VariableShape, VariablesWriter } from './api';

export interface EditEnv {
  variables: VariablesWriter;
  /** The file as it is now: read just before the edit, not a stale copy. */
  snapshot: VariableSnapshot;
  adapted: AdaptedGraph;
  commitUndo(): void;
}

export type EditResult = { ok: true } | { ok: false; message: string };

const ok: EditResult = { ok: true };
const refuse = (message: string): EditResult => ({ ok: false, message });
const EDITABLE = new Set(['COLOR', 'FLOAT', 'STRING']);

/** What is to be written into one mode. */
type Intent = { alias: string } | { literal: SnapValue };

class Refused extends Error {}
const refused = (message: string): never => { throw new Refused(message); };

export async function applyEdit(edit: Edit, env: EditEnv): Promise<EditResult> {
  try {
    switch (edit.kind) {
      case 'value':     return await setValue(edit, env);
      case 'unlink':    return await unlink(edit, env);
      case 'rename':    return await rename(edit, env);
      case 'create':    return await create(edit, env);
      case 'createCollection': return await createCollection(edit, env);
      case 'remap':     return await remap(edit, env);
      case 'duplicate': return await duplicate(edit, env);
      case 'delete':    return await remove(edit, env);
      case 'createSet':      return await createSet(edit, env);
      case 'regenerateSet':  return await regenerateSet(edit, env);
      case 'createModifier': return await createModifier(edit, env);
    }
  } catch (err) {
    if (err instanceof Refused) { return refuse(err.message); }
    return refuse(editCopy.figmaRefused(err instanceof Error ? err.message : String(err)));
  }
}

// ── Finding what an edit means ─────────────────────────────────────────────────

const byId = (env: EditEnv, id: string): SnapVariable | undefined => env.snapshot.variables.find(v => v.id === id);

const collectionNameOf = (env: EditEnv, v: SnapVariable): string => env.snapshot.collections.find(c => c.id === v.collectionId)?.name ?? '';

/** What a message calls a variable: `collection/group/variable`. A name that is not in the file is shown as it was typed. */
function label(env: EditEnv, cssName: string): string {
  const id = env.adapted.index.variableIdByName[cssName];
  const v = id ? byId(env, id) : undefined;
  return v ? variablePath(collectionNameOf(env, v), v.name) : cssName.replace(/^--/, '');
}

/**
 * The variable a link points at: named by its path (`Primitives/colors/blue`) or, as `var(--blue)` has it, by its CSS
 * name. A path typed without its collection's name at the start does not find one.
 */
function linkedTo(env: EditEnv, target: string): SnapVariable | undefined {
  const cssId = (name: string) => env.adapted.index.variableIdByName[name];
  const id = target.startsWith('--')
    ? cssId(target)
    : env.snapshot.variables.find(v => variablePath(collectionNameOf(env, v), v.name) === target)?.id ?? cssId(`--${target}`);
  return id ? byId(env, id) : undefined;
}

/** The variable a card's CSS name stands for, writable. */
async function target(env: EditEnv, name: string): Promise<{ snap: SnapVariable; live: VariableShape }> {
  const id = env.adapted.index.variableIdByName[name];
  const snap = id ? byId(env, id) : undefined;
  if (!snap) { return refused(editCopy.noSuchVariable(label(env, name))); }
  if (snap.remote) { return refused(editCopy.library(label(env, name))); }
  const live = await env.variables.getVariableByIdAsync(snap.id);
  if (!live) { return refused(editCopy.noSuchVariable(label(env, name))); }
  return { snap, live };
}

/** The mode a card is drawn in: the base one unless it names a theme. */
function modeOf(env: EditEnv, snap: SnapVariable, name: string, theme: string | undefined): string {
  const base = env.adapted.graph.defaultTheme ?? '';
  const modeId = env.adapted.index.modeIdByTheme[snap.collectionId]?.[theme ?? base];
  return modeId ?? refused(editCopy.noMode(label(env, name), theme ?? base));
}

/** Whether `from` reaches `to` by following aliases, in any mode. */
function reaches(env: EditEnv, from: SnapVariable, to: string, seen = new Set<string>()): boolean {
  if (from.id === to) { return true; }
  if (seen.has(from.id)) { return false; }
  seen.add(from.id);
  return Object.values(from.valuesByMode).some(value => {
    if (!isAlias(value)) { return false; }
    const next = byId(env, value.id);
    return !!next && reaches(env, next, to, seen);
  });
}

/** What the text typed on a card means for a variable: a link to another, or a literal of its type. */
function intentOf(env: EditEnv, snap: SnapVariable, name: string, text: string): Intent {
  const targetName = aliasTarget(text);
  if (targetName) {
    const other = linkedTo(env, targetName);
    if (!other) { return refused(editCopy.noSuchVariable(targetName)); }
    const [from, to] = [label(env, name), variablePath(collectionNameOf(env, other), other.name)];
    if (other.id === snap.id) { return refused(editCopy.linksToItself(from)); }
    if (other.resolvedType !== snap.resolvedType) {
      return refused(editCopy.needsSameType(from, snap.resolvedType, to, other.resolvedType));
    }
    if (reaches(env, other, snap.id)) { return refused(editCopy.makesALoop(from, to)); }
    return { alias: other.id };
  }
  const parsed = parseValue(snap.resolvedType, text);
  if (!parsed.ok) { return refused(parsed.message); }
  return { literal: parsed.value };
}

// ── Writing, and reading back ──────────────────────────────────────────────────

const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;

function sameValue(a: SnapValue | undefined, b: SnapValue): boolean {
  if (isAlias(a) || isAlias(b)) { return isAlias(a) && isAlias(b) && a.id === b.id; }
  if (typeof a === 'object' && a !== null && typeof b === 'object' && 'r' in a && 'r' in b) {
    const x = a as { r: number; g: number; b: number; a?: number }, y = b as { r: number; g: number; b: number; a?: number };
    return near(x.r, y.r) && near(x.g, y.g) && near(x.b, y.b) && near(x.a ?? 1, y.a ?? 1);
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Write one mode and check Figma kept it: a loop-closing alias is dropped without a word. */
async function write(env: EditEnv, live: VariableShape, modeId: string, intent: Intent, shownAs: string): Promise<void> {
  const value: SnapValue = 'alias' in intent
    ? await env.variables.createVariableAliasByIdAsync(intent.alias)
    : intent.literal;
  live.setValueForMode(modeId, value as VariableValue);
  if (!sameValue(live.valuesByMode[modeId] as SnapValue | undefined, value)) { refused(editCopy.notApplied(shownAs)); }
}

// ── The edits ──────────────────────────────────────────────────────────────────

async function setValue(edit: Extract<Edit, { kind: 'value' }>, env: EditEnv): Promise<EditResult> {
  const { snap, live } = await target(env, edit.name);
  if (!EDITABLE.has(snap.resolvedType)) { return refuse(editCopy.notEditable(label(env, edit.name), snap.resolvedType)); }
  const modeId = modeOf(env, snap, edit.name, edit.theme);
  // A value that is not one of this variable's type, and says plainly that it is of another (a colour on a number),
  // changes its type. Plain words do not: they are more likely a typo, and the type is not worth losing to one.
  const fits = !!aliasTarget(edit.value) || parseValue(snap.resolvedType, edit.value).ok;
  const said = fits ? undefined : explicitType(edit.value);
  if (said && said !== snap.resolvedType) {
    await retype(env, snap, live, said as RemapType, { modeId, text: edit.value });
    env.commitUndo();
    return ok;
  }
  const intent = intentOf(env, snap, edit.name, edit.value);
  await write(env, live, modeId, intent, label(env, edit.name));
  env.commitUndo();
  return ok;
}

/** The literal a variable resolves to in a mode, following aliases (into another collection, its default mode). */
function resolveLiteral(env: EditEnv, snap: SnapVariable, modeId: string): SnapValue | undefined {
  let current = snap, mode = modeId;
  for (let hops = 0; hops < 16; hops++) {
    const value = current.valuesByMode[mode];
    if (value === undefined) { return undefined; }
    if (!isAlias(value)) { return value; }
    const next = byId(env, value.id);
    if (!next) { return undefined; }
    if (next.collectionId !== current.collectionId) {
      mode = env.snapshot.collections.find(c => c.id === next.collectionId)?.defaultModeId ?? mode;
    }
    current = next;
  }
  return undefined;
}

async function unlink(edit: Extract<Edit, { kind: 'unlink' }>, env: EditEnv): Promise<EditResult> {
  const { snap, live } = await target(env, edit.name);
  const modeId = modeOf(env, snap, edit.name, edit.theme);
  if (!isAlias(snap.valuesByMode[modeId])) { return refuse(editCopy.nothingToUnlink(label(env, edit.name))); }
  const kept = resolveLiteral(env, snap, modeId);
  if (kept === undefined) { return refuse(editCopy.noValueToKeep(label(env, edit.name))); }
  await write(env, live, modeId, { literal: kept }, label(env, edit.name));
  env.commitUndo();
  return ok;
}

// ── Changing a variable's type ───────────────────────────────────────────────────
//
// Figma cannot change the type of a variable, so it is made again: the old one gets out of the way, a new one takes its
// name in the same collection, and the old one is removed. The new one is last in its collection, as Figma has no way to
// put it back where it was. What links to the old one cannot link to one of another type, so it keeps the value it had.

/** The value a mode gets when the one it had does not fit the new type. */
const RESET: Record<RemapType, string> = { COLOR: '#000000', FLOAT: '0', STRING: 'Text' };

/** What a mode's value reads as, for another type to take. Undefined when there is nothing to read. */
function textOf(env: EditEnv, snap: SnapVariable, modeId: string): string | undefined {
  const value = resolveLiteral(env, snap, modeId);
  if (value === undefined) { return undefined; }
  const mapped = mapLiteral(snap, value);
  return mapped.unsupported ? undefined : mapped.rawValue;
}

/**
 * Make `snap` a variable of type `to`. Each mode keeps its value when it reads as the new type, and otherwise takes
 * `typed.text` (the value that was typed, for the mode it was typed in, and as the fallback for the rest) or a reset
 * value. A failure part-way puts everything back.
 */
async function retype(
  env: EditEnv, snap: SnapVariable, live: VariableShape, to: RemapType, typed?: { modeId: string; text: string },
): Promise<void> {
  const collection = env.snapshot.collections.find(c => c.id === snap.collectionId);
  const liveCollection = await env.variables.getVariableCollectionByIdAsync(snap.collectionId);
  const shown = variablePath(collection?.name ?? '', snap.name);
  if (!collection || !liveCollection) { return refused(editCopy.noSuchVariable(shown)); }

  // Everything is worked out before anything is written.
  const fallback = parseValue(to, typed?.text ?? RESET[to]);
  if (!fallback.ok) { return refused(fallback.message); }
  const values = liveCollection.modes.map(({ modeId }): [string, SnapValue] => {
    if (typed?.modeId === modeId) { return [modeId, fallback.value]; }
    const text = textOf(env, snap, modeId);
    const kept = text === undefined ? undefined : parseValue(to, text);
    return [modeId, kept?.ok ? kept.value : fallback.value];
  });
  const linkers: Array<{ snap: SnapVariable; live: VariableShape; kept: Array<[string, SnapValue]> }> = [];
  for (const other of env.snapshot.variables) {
    if (other.id === snap.id || other.remote) { continue; }
    const modes = Object.keys(other.valuesByMode).filter(m => { const v = other.valuesByMode[m]; return isAlias(v) && v.id === snap.id; });
    if (modes.length === 0) { continue; }
    const kept = modes.map((m): [string, SnapValue | undefined] => [m, resolveLiteral(env, other, m)]);
    if (kept.some(([, value]) => value === undefined)) { return refused(editCopy.noValueToKeep(variablePath(collectionNameOf(env, other), other.name))); }
    const handle = await env.variables.getVariableByIdAsync(other.id);
    if (handle) { linkers.push({ snap: other, live: handle, kept: kept as Array<[string, SnapValue]> }); }
  }

  const undo: Array<() => Promise<void> | void> = [];
  try {
    // Figma keeps names in a collection apart, so the old one steps aside first.
    const taken = new Set(env.snapshot.variables.filter(v => v.collectionId === snap.collectionId).map(v => v.name));
    let aside = `${snap.name} (remapping)`;
    for (let n = 2; taken.has(aside); n++) { aside = `${snap.name} (remapping ${n})`; }
    live.name = aside;
    undo.push(() => { live.name = snap.name; });

    const made = env.variables.createVariable(snap.name, liveCollection, to as VariableResolvedDataType);
    undo.push(() => made.remove());
    for (const [modeId, value] of values) { await write(env, made, modeId, { literal: value }, shown); }
    made.description = snap.description;
    made.hiddenFromPublishing = snap.hiddenFromPublishing;
    // The CSS name can come from a code syntax, so it is kept: the card is the same card.
    for (const [platform, text] of Object.entries(snap.codeSyntax)) { made.setVariableCodeSyntax(platform as CodeSyntaxPlatform, text); }

    for (const linker of linkers) {
      for (const [modeId, kept] of linker.kept) {
        const was = linker.snap.valuesByMode[modeId];
        await write(env, linker.live, modeId, { literal: kept }, variablePath(collectionNameOf(env, linker.snap), linker.snap.name));
        undo.push(() => linker.live.setValueForMode(modeId, was as VariableValue));
      }
    }
  } catch (err) {
    for (const back of undo.reverse()) { try { await back(); } catch { /* put back what can be */ } }
    throw err;
  }

  live.remove();
  const left = new Set((await env.variables.getLocalVariablesAsync()).map(v => v.id));
  if (left.has(live.id)) { refused(editCopy.notApplied(shown)); }
}

async function remap(edit: Extract<Edit, { kind: 'remap' }>, env: EditEnv): Promise<EditResult> {
  const { snap, live } = await target(env, edit.name);
  if (snap.resolvedType === edit.to) { return ok; }
  await retype(env, snap, live, edit.to);
  env.commitUndo();
  return ok;
}

async function rename(edit: Extract<Edit, { kind: 'rename' }>, env: EditEnv): Promise<EditResult> {
  const { snap, live } = await target(env, edit.name);
  // What was typed is the path a card shows: the collection, the groups, the variable. The collection cannot be
  // changed here, so its name at the start is only dropped; what is left is the variable's name, groups included.
  const collection = collectionNameOf(env, snap);
  const typed = edit.newName.trim().replace(/^--/, '');
  const rest = typed.startsWith(`${collection}/`) ? typed.slice(collection.length + 1) : typed;
  const full = rest.split('/').map(part => part.trim()).filter(Boolean).join('/');
  if (!full) { return refuse(editCopy.nameEmpty); }
  if (full === snap.name) { return ok; }
  const path = variablePath(collection, full);
  if (env.snapshot.variables.some(o => o.collectionId === snap.collectionId && o.id !== snap.id && o.name === full)) {
    return refuse(editCopy.nameTaken(path));
  }
  live.name = full;
  if (live.name !== full) { return refuse(editCopy.notApplied(label(env, edit.name))); }
  env.commitUndo();
  return ok;
}

/** A name as typed, as Figma keeps it: no CSS dashes, and a slash puts it in a group. Empty when nothing is left. */
const figmaName = (typed: string): string =>
  typed.trim().replace(/^--/, '').split('/').map(part => part.trim()).filter(Boolean).join('/');

/** The collection something new goes in: the one named, or the file's first. Never a library's. */
function collectionFor(env: EditEnv, named: string | undefined): SnapCollection {
  const collections = env.snapshot.collections.filter(c => !c.remote);
  return named
    ? collections.find(c => c.name === named) ?? refused(editCopy.noCollectionNamed(named))
    : collections[0] ?? refused(editCopy.noCollection);
}

const nameIsTaken = (env: EditEnv, collection: SnapCollection, name: string): boolean =>
  env.snapshot.variables.some(v => v.collectionId === collection.id && v.name === name);

async function create(edit: Extract<Edit, { kind: 'create' }>, env: EditEnv): Promise<EditResult> {
  // A slash in the name puts the variable in a group, as it does in Figma.
  const name = figmaName(edit.name);
  if (!name) { return refuse(editCopy.nameEmpty); }

  const collection = collectionFor(env, edit.collection);
  if (nameIsTaken(env, collection, name)) { return refuse(editCopy.nameTaken(variablePath(collection.name, name))); }

  // A link makes the new variable the type of what it links to; anything else is read from the text.
  const targetName = aliasTarget(edit.value);
  const other = targetName ? linkedTo(env, targetName) : undefined;
  if (targetName && !other) { return refuse(editCopy.noSuchVariable(targetName)); }
  const type = other?.resolvedType ?? inferType(edit.value);
  if (!EDITABLE.has(type)) { return refuse(editCopy.notEditable(variablePath(collection.name, name), type)); }

  const parsed = other ? undefined : parseValue(type, edit.value);
  if (parsed && !parsed.ok) { return refuse(parsed.message); }
  const intent: Intent = other ? { alias: other.id } : { literal: (parsed as { ok: true; value: SnapValue }).value };

  const liveCollection = await env.variables.getVariableCollectionByIdAsync(collection.id);
  if (!liveCollection) { return refuse(editCopy.noCollectionNamed(collection.name)); }
  const created = env.variables.createVariable(name, liveCollection, type as VariableResolvedDataType);
  try {
    for (const mode of liveCollection.modes) { await write(env, created, mode.modeId, intent, variablePath(collection.name, name)); }
  } catch (err) {
    created.remove();    // half a variable is worse than none
    throw err;
  }
  env.commitUndo();
  return ok;
}

async function createCollection(edit: Extract<Edit, { kind: 'createCollection' }>, env: EditEnv): Promise<EditResult> {
  const name = edit.name.trim();
  if (!name) { return refuse(editCopy.collectionNameEmpty); }
  // A column is found by its collection's name, so two with one name could not be told apart.
  if (env.snapshot.collections.some(c => c.name === name)) { return refuse(editCopy.collectionNameTaken(name)); }
  const made = env.variables.createVariableCollection(name);
  if (made.name !== name) { return refuse(editCopy.notApplied(name)); }
  env.commitUndo();
  return ok;
}

async function duplicate(edit: Extract<Edit, { kind: 'duplicate' }>, env: EditEnv): Promise<EditResult> {
  const { snap } = await target(env, edit.name);
  const collection = env.snapshot.collections.find(c => c.id === snap.collectionId);
  const liveCollection = await env.variables.getVariableCollectionByIdAsync(snap.collectionId);
  if (!collection || !liveCollection) { return refuse(editCopy.noSuchVariable(label(env, edit.name))); }

  const group = snap.name.includes('/') ? snap.name.slice(0, snap.name.lastIndexOf('/') + 1) : '';
  const leaf = leafOf(snap.name);
  const taken = new Set(env.snapshot.variables.filter(v => v.collectionId === snap.collectionId).map(v => v.name));
  let copy = `${group}${leaf} copy`;
  for (let n = 2; taken.has(copy); n++) { copy = `${group}${leaf} copy ${n}`; }

  const made = env.variables.createVariable(copy, liveCollection, snap.resolvedType as VariableResolvedDataType);
  try {
    for (const mode of liveCollection.modes) {
      const value = snap.valuesByMode[mode.modeId];
      if (value !== undefined) { made.setValueForMode(mode.modeId, value as VariableValue); }
    }
    made.scopes = [...snap.scopes] as typeof made.scopes;
    made.description = snap.description;
  } catch (err) {
    made.remove();
    throw err;
  }
  env.commitUndo();
  return ok;
}

async function remove(edit: Extract<Edit, { kind: 'delete' }>, env: EditEnv): Promise<EditResult> {
  const found: Array<{ name: string; live: VariableShape }> = [];
  for (const name of edit.names) {
    const id = env.adapted.index.variableIdByName[name];
    if (!id || !byId(env, id)) { continue; }          // already gone: nothing to do for it
    const { live } = await target(env, name);          // …but a library variable stops the whole edit
    found.push({ name, live });
  }
  if (found.length === 0) { return refuse(editCopy.nothingToDelete); }
  for (const { live } of found) { live.remove(); }
  // A deleted variable can still be fetched by id; the local list is what says it is gone.
  const left = new Set((await env.variables.getLocalVariablesAsync()).map(v => v.id));
  if (found.some(f => left.has(f.live.id))) { return refuse(editCopy.notApplied(label(env, found[0].name))); }
  env.commitUndo();
  return ok;
}

// ── Generated sets and colours (VAR-46, VAR-183) ──────────────────────────────
//
// Figma has no shades set, no spacing scale and no colour made from another: a variable holds a value or a
// link. What the generators make is written as plain values, and each variable keeps the recipe (`generator`,
// in its plugin data) so the UI can open the generator again where it was left. The colour maths is done
// before an edit arrives (the UI's culori engine); here it is only checked, written, and kept.

/** Keep how a variable was made, beside it. */
const keepGenerator = (live: VariableShape, generator: GeneratorRecord) =>
  live.setSharedPluginData(PLUGIN_DATA_NAMESPACE, GENERATOR_KEY, JSON.stringify(generator));

/** The one type every step's value reads as, or a refusal. */
function typeOfSteps(steps: ReadonlyArray<{ value: string }>): 'COLOR' | 'FLOAT' {
  const types = new Set(steps.map(s => explicitType(s.value)));
  const [type] = [...types];
  return types.size === 1 && (type === 'COLOR' || type === 'FLOAT') ? type : refused(editCopy.setMixedTypes);
}

const literalOf = (type: string, text: string): SnapValue => {
  const parsed = parseValue(type, text);
  return parsed.ok ? parsed.value : refused(parsed.message);
};

async function createSet(edit: Extract<Edit, { kind: 'createSet' }>, env: EditEnv): Promise<EditResult> {
  const prefix = figmaName(edit.prefix);
  if (!prefix) { return refuse(editCopy.setNameEmpty); }
  const collection = collectionFor(env, edit.collection);
  const type = typeOfSteps(edit.steps);

  // One variable per step, named `prefix/step`: a group in Figma, a set on the canvas.
  const seen = new Set<number>();
  const members = edit.steps.filter(s => !seen.has(s.step) && seen.add(s.step))
    .map(s => ({ name: `${prefix}/${s.step}`, literal: literalOf(type, s.value) }));
  const clash = members.find(m => nameIsTaken(env, collection, m.name));
  if (clash) { return refuse(editCopy.nameTaken(variablePath(collection.name, clash.name))); }

  const liveCollection = await env.variables.getVariableCollectionByIdAsync(collection.id);
  if (!liveCollection) { return refuse(editCopy.noCollectionNamed(collection.name)); }
  const made: VariableShape[] = [];
  try {
    for (const m of members) {
      const live = env.variables.createVariable(m.name, liveCollection, type);
      made.push(live);
      for (const mode of liveCollection.modes) { await write(env, live, mode.modeId, { literal: m.literal }, variablePath(collection.name, m.name)); }
      keepGenerator(live, edit.generator);
    }
  } catch (err) {
    for (const live of made) { live.remove(); }    // half a set is worse than none
    throw err;
  }
  env.commitUndo();
  return ok;
}

/** The name a new step takes beside an existing one: its number swapped (`shade-brand/500` → `shade-brand/50`). */
function siblingName(name: string, step: number): string {
  const leaf = leafOf(name);
  const group = name.slice(0, name.length - leaf.length);
  return /\d+$/.test(leaf) ? `${group}${leaf.replace(/\d+$/, String(step))}` : `${name}-${step}`;
}

/**
 * The modes a regeneration writes. A card in a theme: that theme's mode. The base card: the base mode, and every
 * other mode that holds the same value as the base, so a step no theme overrides stays one value, and one a theme
 * does override keeps it.
 */
function modesToWrite(env: EditEnv, snap: SnapVariable, name: string, theme: string | undefined): string[] {
  const own = modeOf(env, snap, name, theme);
  if (theme !== undefined && theme !== (env.adapted.graph.defaultTheme ?? '')) { return [own]; }
  const base = snap.valuesByMode[own];
  return Object.keys(snap.valuesByMode).filter(m => m === own || (base !== undefined && sameValue(snap.valuesByMode[m], base)));
}

async function regenerateSet(edit: Extract<Edit, { kind: 'regenerateSet' }>, env: EditEnv): Promise<EditResult> {
  const prefix = edit.prefix.startsWith('--') ? edit.prefix : `--${edit.prefix}`;
  // The same rule as the VS Code app: every variable of the set takes the nearest step, none is renamed or deleted.
  const existing = readExistingShades(Object.keys(env.adapted.index.variableIdByName), prefix);
  if (existing.length === 0) { return refuse(editCopy.noSetMembers(prefix)); }
  const plan = planShadeRegeneration(prefix, existing, edit.steps);

  // Everything is read and checked before anything is written.
  const updates: Array<{ live: VariableShape; before: Record<string, SnapValue>; modes: string[]; literal: SnapValue; label: string }> = [];
  for (const { name } of existing) {
    const { snap, live } = await target(env, name);
    updates.push({
      live, before: { ...snap.valuesByMode }, modes: modesToWrite(env, snap, name, edit.theme),
      literal: literalOf(snap.resolvedType, plan.updates.get(name) ?? refused(editCopy.noSetMembers(prefix))),
      label: label(env, name),
    });
  }
  // New steps go beside the last one, in its collection and with its type.
  const anchorName = existing[existing.length - 1].name;
  const anchor = (await target(env, anchorName)).snap;
  const collection = env.snapshot.collections.find(c => c.id === anchor.collectionId) ?? refused(editCopy.noSuchVariable(label(env, anchorName)));
  const creates = plan.creates.map(c => {
    const step = Number(c.name.slice(prefix.length + 1));
    const name = siblingName(anchor.name, step);
    if (nameIsTaken(env, collection, name)) { refused(editCopy.nameTaken(variablePath(collection.name, name))); }
    return { name, literal: literalOf(anchor.resolvedType, c.value) };
  });
  const liveCollection = creates.length > 0 ? await env.variables.getVariableCollectionByIdAsync(collection.id) : null;
  if (creates.length > 0 && !liveCollection) { return refuse(editCopy.noCollectionNamed(collection.name)); }

  const made: VariableShape[] = [];
  try {
    for (const u of updates) {
      for (const modeId of u.modes) { await write(env, u.live, modeId, { literal: u.literal }, u.label); }
      keepGenerator(u.live, edit.generator);
    }
    for (const c of creates) {
      const live = env.variables.createVariable(c.name, liveCollection!, anchor.resolvedType as VariableResolvedDataType);
      made.push(live);
      for (const mode of liveCollection!.modes) { await write(env, live, mode.modeId, { literal: c.literal }, variablePath(collection.name, c.name)); }
      keepGenerator(live, edit.generator);
    }
  } catch (err) {
    // Put the set back as it was: the values it had, and none of the new steps.
    for (const u of updates) { for (const [modeId, value] of Object.entries(u.before)) { u.live.setValueForMode(modeId, value as VariableValue); } }
    for (const live of made) { live.remove(); }
    throw err;
  }
  env.commitUndo();
  return ok;
}

/** The theme a mode stands for: the inverse of the index's theme-to-mode table. */
function themeOfMode(env: EditEnv, collectionId: string, modeId: string): string {
  const table = env.adapted.index.modeIdByTheme[collectionId] ?? {};
  return Object.keys(table).find(theme => table[theme] === modeId) ?? (env.adapted.graph.defaultTheme ?? '');
}

const isRgb = (v: SnapValue | undefined): v is { r: number; g: number; b: number; a?: number } =>
  typeof v === 'object' && v !== null && 'r' in v && 'g' in v && 'b' in v;

async function createModifier(edit: Extract<Edit, { kind: 'createModifier' }>, env: EditEnv): Promise<EditResult> {
  const modifier = parseColorModifier(edit.modifier) ?? refused(editCopy.modifierUnreadable);
  const name = figmaName(edit.name);
  if (!name) { return refuse(editCopy.nameEmpty); }
  const collection = collectionFor(env, edit.collection);
  if (nameIsTaken(env, collection, name)) { return refuse(editCopy.nameTaken(variablePath(collection.name, name))); }

  // The colour it is made from: a variable (then its value in each mode) or a literal.
  const ref = aliasTarget(modifier.from);
  const source = ref ? linkedTo(env, ref) ?? refused(editCopy.noSuchVariable(ref)) : undefined;
  if (source && source.resolvedType !== 'COLOR') { return refuse(editCopy.modifierNotColour(ref ?? modifier.from)); }
  const literal = source ? undefined : literalOf('COLOR', modifier.from);
  const sourceCollection = source ? env.snapshot.collections.find(c => c.id === source.collectionId) : undefined;

  // Worked out for each mode of the new variable's collection, from the source's value in the mode of the same theme.
  const values: Array<{ modeId: string; literal: SnapValue }> = collection.modes.map(mode => {
    const theme = themeOfMode(env, collection.id, mode.modeId);
    const sourceMode = source
      ? env.adapted.index.modeIdByTheme[source.collectionId]?.[theme] ?? sourceCollection?.defaultModeId ?? ''
      : '';
    const from = source ? resolveLiteral(env, source, sourceMode) : literal;
    if (!isRgb(from)) { return refused(editCopy.modifierNoValue(ref ?? modifier.from, mode.name)); }
    const made = applyColorModifier(modifier, { r: from.r * 255, g: from.g * 255, b: from.b * 255, alpha: from.a ?? 1 });
    if (!made) { return refused(editCopy.modifierUnreadable); }
    return { modeId: mode.modeId, literal: { r: made.r / 255, g: made.g / 255, b: made.b / 255, a: made.alpha } };
  });

  const liveCollection = await env.variables.getVariableCollectionByIdAsync(collection.id);
  if (!liveCollection) { return refuse(editCopy.noCollectionNamed(collection.name)); }
  const created = env.variables.createVariable(name, liveCollection, 'COLOR');
  try {
    for (const v of values) { await write(env, created, v.modeId, { literal: v.literal }, variablePath(collection.name, name)); }
    keepGenerator(created, { kind: 'modifier', modifier: edit.modifier });
  } catch (err) {
    created.remove();
    throw err;
  }
  env.commitUndo();
  return ok;
}
