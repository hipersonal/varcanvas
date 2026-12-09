// FilesManager model (VAR-75) — the modal's staged edits to the parse set.
//
// The extension decides what auto-detection finds; the user's correction on top
// of it is a `FileScope`: files excluded from parsing, and files added by hand.
// The modal edits a *draft* of that correction and only commits it on Submit, so
// every operation here is a pure `draft -> draft` function and Cancel is free.
//
// All paths are workspace-relative, matching the extension's own.

import type { TokenEntry } from '../types';

export interface FileScope {
  excluded: string[];
  extra:    string[];
}

export const EMPTY_SCOPE: FileScope = { excluded: [], extra: [] };

/** What the modal is showing and will submit. */
export interface FileDraft {
  /** Files currently in the parse set. */
  files: string[];
  scope: FileScope;
}

export function hasScope(scope: FileScope | undefined): boolean {
  return !!scope && (scope.excluded.length > 0 || scope.extra.length > 0);
}

const without = (list: string[], drop: ReadonlySet<string>) => list.filter(f => !drop.has(f));

/**
 * Take files out of the parse set. A file the user added by hand is simply
 * forgotten; an auto-detected one goes on the excluded list, so the next scan
 * does not quietly find it again.
 */
export function removeFromParseSet(draft: FileDraft, selected: readonly string[]): FileDraft {
  const drop = new Set(selected);
  const wasExtra = new Set(draft.scope.extra);
  const newlyExcluded = selected.filter(f => !wasExtra.has(f) && !draft.scope.excluded.includes(f));
  return {
    files: without(draft.files, drop),
    scope: {
      extra:    without(draft.scope.extra, drop),
      excluded: [...draft.scope.excluded, ...newlyExcluded],
    },
  };
}

/**
 * Put files into the parse set. A file that was excluded is simply included
 * again; anything else is a manual addition. Files already in the set are left
 * alone.
 */
export function addToParseSet(draft: FileDraft, picked: readonly string[]): FileDraft {
  const excluded = new Set(draft.scope.excluded);
  const present  = new Set(draft.files);
  const files = [...draft.files];
  const extra = [...draft.scope.extra];
  for (const file of picked) {
    if (present.has(file)) { continue; }
    present.add(file);
    files.push(file);
    if (!excluded.has(file)) { extra.push(file); }
  }
  return {
    files,
    scope: { extra, excluded: without(draft.scope.excluded, new Set(picked)) },
  };
}

/** Compare two scopes for equality, ignoring order. */
export function sameScope(a: FileScope, b: FileScope): boolean {
  const eq = (x: string[], y: string[]) =>
    x.length === y.length && [...x].sort().every((f, i) => f === [...y].sort()[i]);
  return eq(a.excluded, b.excluded) && eq(a.extra, b.extra);
}

// ── Per-file tier ─────────────────────────────────────────────────────────

export type FileTier = 'primitives' | 'semantics' | 'components' | 'mixed' | 'empty';

/**
 * Which tier a file's tokens sit in: primitives (no references), semantics (one
 * step up), components (two or more). A file spanning tiers is "mixed"; one that
 * declares no tokens the graph knows about is "empty".
 */
export function fileTier(file: string, tokens: readonly TokenEntry[]): FileTier {
  const buckets = new Set<FileTier>();
  for (const token of tokens) {
    if (token.file !== file) { continue; }
    buckets.add(token.level <= 0 ? 'primitives' : token.level === 1 ? 'semantics' : 'components');
  }
  if (buckets.size === 0) { return 'empty'; }
  return buckets.size === 1 ? [...buckets][0] : 'mixed';
}

// ── Listing order ─────────────────────────────────────────────────────────

/** Folder first, then file name — the order a file explorer would list them in. */
export function sortByFolderThenName(files: readonly string[]): string[] {
  const split = (f: string) => {
    const at = f.lastIndexOf('/');
    return { dir: at < 0 ? '' : f.slice(0, at), name: at < 0 ? f : f.slice(at + 1) };
  };
  return [...files].sort((a, b) => {
    const x = split(a);
    const y = split(b);
    return x.dir.localeCompare(y.dir) || x.name.localeCompare(y.name);
  });
}
