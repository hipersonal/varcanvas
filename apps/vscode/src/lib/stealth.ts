// Stealth mode: var(anvas leaves no trace in a project's code or commits. It writes no comments in the
// token files (see `insertSet` and `scaffoldStylesheet` in writeback.ts), and its own file, the sidecar, is
// listed in the `.gitignore` beside it.
//
// The lines it adds to `.gitignore` are remembered, so turning it off takes back those and no others: a line
// the person wrote themselves stays. Nothing explains the lines in the file, since that would give it away.
//
// Pure: no vscode, no fs.

import { normaliseIdList } from './sidecar';

export interface StealthState {
  on: boolean;
  /** The `.gitignore` lines that turning it on added. */
  ignored: string[];
}

/** The state in a sidecar. Anything but a literal `true` is off. */
export function normaliseStealth(meta: { stealthMode?: unknown; gitignoreAdded?: unknown }): StealthState {
  return { on: meta.stealthMode === true, ignored: normaliseIdList(meta.gitignoreAdded) };
}

/** What to write for the stealth keys. Off with nothing added leaves both out of the file. */
export function stealthFields(state: StealthState): Record<string, unknown> {
  return {
    ...(state.on ? { stealthMode: true } : {}),
    ...(state.ignored.length > 0 ? { gitignoreAdded: state.ignored } : {}),
  };
}

const eolOf = (text: string) => (text.includes('\r\n') ? '\r\n' : '\n');
/** The file a line ignores, when it names one at any depth or at the root: `x`, `/x` and `**` + `/x` are one. */
const named = (line: string) => line.trim().replace(/^(?:\*\*)?\//, '');

/** `text` with a line for each of `names` it does not have yet, and which those were. */
export function addIgnores(text: string, names: readonly string[]): { text: string; added: string[] } {
  const have = new Set(text.split(/\r?\n/).map(named));
  const added = names.filter(n => !have.has(n));
  if (added.length === 0) { return { text, added }; }
  const eol = eolOf(text);
  const start = text === '' || text.endsWith('\n') ? text : text + eol;
  return { text: start + added.join(eol) + eol, added };
}

/** `text` without the lines that are exactly one of `names`: the ones `addIgnores` writes. */
export function removeIgnores(text: string, names: readonly string[]): string {
  const eol = eolOf(text);
  return text.split(/\r?\n/).filter(line => !names.includes(line)).join(eol);
}

const list = (names: readonly string[]) => names.join(' and ');

export const stealthMessage = {
  on: (added: readonly string[], unsaved: boolean) => 'Stealth mode is on.'
    + (added.length > 0 ? ` Added ${list(added)} to .gitignore.` : ' .gitignore already covers the file var(anvas keeps.')
    + (unsaved ? ' .gitignore had unsaved changes, so save it yourself.' : ''),
  off: (removed: readonly string[], unsaved: boolean) => 'Stealth mode is off.'
    + (removed.length > 0 ? ` Removed ${list(removed)} from .gitignore.` : '')
    + (unsaved ? ' .gitignore had unsaved changes, so save it yourself.' : ''),
  /** Git keeps following a file it already tracks, whatever .gitignore says. */
  tracked: (names: readonly string[]) =>
    `Git already tracks ${list(names)}, so .gitignore has no effect on it. To stop, run: git rm --cached ${names.join(' ')}`,
  failed: (on: boolean, names: readonly string[]) =>
    `Stealth mode is ${on ? 'on' : 'off'}, but .gitignore could not be changed. ${on ? 'Add' : 'Remove'} ${list(names)} yourself.`,
} as const;
