// Moving tokens by dropping them (VAR-170): one gesture for the order within a file
// and for moves between files.
//
// A drop is an address, not a distance: a file, and a neighbour in it — the token
// the dropped ones go after, else the one they go before. What the write-back does
// follows from how that address differs from where each token is now:
//
//   - every token is already in the target file → the declarations are permuted in
//     place (`permuteDecls`), which also keeps a themed block in step;
//   - any token is in another file → its lines are cut from there and pasted at the
//     address (`takeDecls` / `placeDecls`), value byte for byte;
//   - a token whose scope differs from the target's block → refused. That changes
//     which theme the value belongs to, which is VAR-168's business, not a side
//     effect of a drag.
//
// Pure: it takes the files' text and returns their new text. Nothing here reads a
// file, stages an edit or knows about the canvas.

import { placeJsonTokens, takeJsonTokens } from './jsonEdit';
import { permuteDecls, placeDecls, scanDecls, takeDecls } from './writeback';

/** A token being moved, and where its base declaration is now. */
export interface MovingToken { name: string; file: string; scope: string }

/** Where the tokens go: a file, and a neighbour in it. */
export interface MoveTarget { file: string; after?: string; before?: string }

export type MoveRefusal =
  /** A token is not declared where the canvas said (the file moved on, or the token is gone). */
  | 'missing'
  /** A token's scope differs from the target's. */
  | 'scope';

export type MoveOutcome =
  | { status: 'applied'; texts: Map<string, string>; moved: number; crossFile: boolean }
  /** The files already say this: nothing to write, so nothing to commit. */
  | { status: 'noop' }
  | { status: 'refused'; reason: MoveRefusal };

/** Plan a move over the current text of the files involved (`texts`, by workspace-relative path). */
export function planMove(
  texts: ReadonlyMap<string, string>,
  moving: readonly MovingToken[],
  target: MoveTarget,
): MoveOutcome {
  if (moving.length === 0) { return { status: 'noop' }; }
  const movingNames = new Set(moving.map(m => m.name));
  // A neighbour that is itself moving is no address: the drop is relative to what stays.
  const at: MoveTarget = {
    file: target.file,
    ...(target.after  && !movingNames.has(target.after)  ? { after:  target.after }  : {}),
    ...(target.before && !movingNames.has(target.before) ? { before: target.before } : {}),
  };
  const sameFile = moving.every(m => m.file === at.file);
  const outcome = sameFile ? planInFile(texts, moving, at) : planAcrossFiles(texts, moving, at);
  if (outcome.status !== 'applied') { return outcome; }
  const changed = [...outcome.texts].some(([file, text]) => text !== texts.get(file));
  return changed ? outcome : { status: 'noop' };
}

/** The base scope a drop lands in: the neighbour's, else the first moving token's. */
function scopeOf(text: string, at: MoveTarget, fallback: string): string {
  const neighbour = scanDecls(text).find(d => d.name === at.after) ?? scanDecls(text).find(d => d.name === at.before);
  return neighbour?.scope ?? fallback;
}

function planInFile(texts: ReadonlyMap<string, string>, moving: readonly MovingToken[], at: MoveTarget): MoveOutcome {
  const text = texts.get(at.file);
  if (text === undefined) { return { status: 'refused', reason: 'missing' }; }
  const scope = scopeOf(text, at, moving[0].scope);
  if (moving.some(m => m.scope !== scope)) { return { status: 'refused', reason: 'scope' }; }

  const inScope = scanDecls(text).filter(d => d.scope === scope).map(d => d.name);
  const names = new Set(inScope);
  if (moving.some(m => !names.has(m.name))) { return { status: 'refused', reason: 'missing' }; }

  // The block's order with the moving tokens lifted out, and put back at the address.
  const staying = inScope.filter(n => !moving.some(m => m.name === n));
  const index = at.after ? staying.indexOf(at.after) + 1
    : at.before ? staying.indexOf(at.before)
    : staying.length;
  const insertAt = index < 0 || (at.after && !staying.includes(at.after)) ? staying.length : index;
  const order = [...staying.slice(0, insertAt), ...moving.map(m => m.name), ...staying.slice(insertAt)];

  const out = permuteDecls(text, order);
  return { status: 'applied', texts: new Map([[at.file, out]]), moved: moving.length, crossFile: false };
}

function planAcrossFiles(texts: ReadonlyMap<string, string>, moving: readonly MovingToken[], at: MoveTarget): MoveOutcome {
  const targetText = texts.get(at.file);
  if (targetText === undefined) { return { status: 'refused', reason: 'missing' }; }

  // Cut every token from the file that holds it — the target's own tokens too, so they
  // are pasted together with the others, in the order the drop gave.
  const out = new Map<string, string>();
  const cut = new Map<string, ReturnType<typeof takeDecls>['taken'][number]>();
  const files = [...new Set(moving.map(m => m.file))];
  for (const file of files) {
    const text = texts.get(file);
    if (text === undefined) { return { status: 'refused', reason: 'missing' }; }
    const picks = moving.filter(m => m.file === file);
    const { text: rest, taken } = takeDecls(text, picks.map(m => ({ name: m.name, scope: m.scope })));
    if (taken.length !== picks.length) { return { status: 'refused', reason: 'missing' }; }
    out.set(file, rest);
    for (const t of taken) { cut.set(t.name, t); }
  }

  const base = out.get(at.file) ?? targetText;
  const scope = scopeOf(base, at, moving[0].scope);
  if (moving.some(m => m.scope !== scope)) { return { status: 'refused', reason: 'scope' }; }

  const placed = placeDecls(base, moving.map(m => cut.get(m.name)!), { scope, ...(at.after ? { after: at.after } : {}), ...(at.before ? { before: at.before } : {}) });
  if (placed === null) { return { status: 'refused', reason: 'scope' }; }
  out.set(at.file, placed);
  return { status: 'applied', texts: out, moved: moving.length, crossFile: true };
}

// ── JSON (Style Dictionary) ─────────────────────────────────────────────────
//
// There a token's name is its path, so a move cannot change the group it is in: that
// would rename it and break every alias to it. The group is therefore the token's own,
// and the address only says where in that group (in the target file) it goes.

/** A token being moved in a JSON project: where it is, and its DTCG path. */
export interface MovingJsonToken { name: string; file: string; path: string[] }

/** `after` / `before` are token names; `after` and `before` count only when they share the group. */
export interface JsonMoveTarget {
  file: string;
  after?:  { name: string; path: string[] };
  before?: { name: string; path: string[] };
}

export type JsonMoveOutcome =
  | { status: 'applied'; texts: Map<string, string>; moved: number; crossFile: boolean }
  | { status: 'noop' }
  | { status: 'refused'; reason: MoveRefusal };

const sameGroup = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.slice(0, -1).every((k, i) => k === b[i]);

export function planJsonMove(
  texts: ReadonlyMap<string, string>,
  moving: readonly MovingJsonToken[],
  target: JsonMoveTarget,
): JsonMoveOutcome {
  if (moving.length === 0) { return { status: 'noop' }; }
  // Tokens that all share a group, or the move would rename some of them.
  if (moving.some(m => !sameGroup(m.path, moving[0].path))) { return { status: 'refused', reason: 'scope' }; }
  const group = moving[0].path.slice(0, -1);
  const movingNames = new Set(moving.map(m => m.name));
  const key = (n?: { name: string; path: string[] }) =>
    n && !movingNames.has(n.name) && sameGroup(n.path, moving[0].path) ? n.path[n.path.length - 1] : undefined;
  const after = key(target.after);
  const before = key(target.before);

  const out = new Map<string, string>();
  const cut: ReturnType<typeof takeJsonTokens>['taken'] = [];
  for (const file of [...new Set(moving.map(m => m.file))]) {
    const text = texts.get(file);
    if (text === undefined) { return { status: 'refused', reason: 'missing' }; }
    const picks = moving.filter(m => m.file === file);
    const { text: rest, taken } = takeJsonTokens(text, picks.map(m => m.path));
    if (taken.length !== picks.length) { return { status: 'refused', reason: 'missing' }; }
    out.set(file, rest);
    cut.push(...taken);
  }
  const base = out.get(target.file) ?? texts.get(target.file);
  if (base === undefined) { return { status: 'refused', reason: 'missing' }; }
  // In the order the drop gave, not the order the files were visited in.
  const ordered = moving.map(m => cut.find(c => c.key === m.path[m.path.length - 1] && sameGroup(m.path, [...group, c.key]))!);
  out.set(target.file, placeJsonTokens(base, group, ordered, { ...(after ? { after } : {}), ...(before ? { before } : {}) }));

  const crossFile = moving.some(m => m.file !== target.file);
  const changed = [...out].some(([file, text]) => text !== texts.get(file));
  return changed ? { status: 'applied', texts: out, moved: moving.length, crossFile } : { status: 'noop' };
}

// ── Load order ──────────────────────────────────────────────────────────────

/** What the warning needs to know about a token. */
export interface OrderedToken { name: string; file: string; refs: readonly string[] }

/**
 * The moved tokens that, after a move between files, load after something that uses
 * them when they did not before. Moving a declaration to a file that loads later can
 * change which declaration wins, or what a dependent reads at the time it is evaluated,
 * so the move is made but the user is told. `fileOrder` is the load order; a file it
 * does not list loads after every file that it does.
 */
export function loadedAfterDependents(
  moving: readonly { name: string; file: string }[],
  targetFile: string,
  tokens: readonly OrderedToken[],
  fileOrder: readonly string[],
): string[] {
  const at = (file: string) => { const i = fileOrder.indexOf(file); return i < 0 ? fileOrder.length : i; };
  const names = new Set(moving.map(m => m.name));
  const target = at(targetFile);
  return moving
    .filter(m => m.file !== targetFile)
    .filter(m => tokens.some(d => !names.has(d.name) && d.refs.includes(m.name) && target > at(d.file) && at(m.file) <= at(d.file)))
    .map(m => m.name);
}
