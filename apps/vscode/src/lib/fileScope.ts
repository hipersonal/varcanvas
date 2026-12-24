// File scope — which files the parse set covers (VAR-75, FilesManager).
//
// Auto-detection (a glob for CSS, the Style Dictionary sources for JSON) decides
// what is *found*; the scope is the user's correction on top of it:
//
//   excluded  auto-detected files the user does not want parsed
//   extra     files the user added by hand, e.g. living outside the default globs
//
// Both hold workspace-relative paths, so they survive the project being moved or
// cloned, and both persist in the sidecar. Pure: no fs, no vscode — the caller
// supplies what exists on disk.

import * as path from 'path';
import type { SdBuild } from './sdConfigScan';
import { toGlobPath, toPosix } from './paths';
export { folderPath, pickColumnTargetFile, type ColumnFileToken } from './columnFile';

export interface FileScope {
  excluded: string[];
  extra:    string[];
}

export const EMPTY_FILE_SCOPE: FileScope = { excluded: [], extra: [] };

export type ScopeMode = 'css' | 'json';

const EXTENSIONS: Record<ScopeMode, string> = { css: '.css', json: '.json' };

/** True when the reader for `mode` can actually parse this file. */
export function isCompatibleFile(file: string, mode: ScopeMode): boolean {
  return file.toLowerCase().endsWith(EXTENSIONS[mode]);
}

/** A workspace-relative path: not absolute, and never climbing out of the root. */
export function isWorkspaceRelative(file: string): boolean {
  if (file.length === 0 || path.isAbsolute(file)) { return false; }
  return !path.normalize(file).split(path.sep).includes('..');
}

/**
 * Coerce an untrusted payload (sidecar contents, a webview message) into a
 * well-formed scope: strings only, workspace-relative only, de-duplicated. A
 * path that is both excluded and extra is treated as extra — the later, more
 * deliberate act — so the two lists never contradict each other.
 */
export function normaliseScope(raw: unknown): FileScope {
  const clean = (value: unknown): string[] => {
    if (!Array.isArray(value)) { return []; }
    const seen = new Set<string>();
    for (const item of value) {
      if (typeof item === 'string' && isWorkspaceRelative(item)) { seen.add(item); }
    }
    return [...seen];
  };
  const source = (raw ?? {}) as Partial<FileScope>;
  const extra = clean(source.extra);
  const extraSet = new Set(extra);
  return { excluded: clean(source.excluded).filter(f => !extraSet.has(f)), extra };
}

/**
 * The parse set for a mode: what was discovered, minus the excluded files, plus
 * the extras. De-duplicated, discovery order first. Extras the reader cannot
 * parse are ignored — a stylesheet added in a JSON-sourced project would only be
 * overwritten by the next build.
 */
export function applyFileScope(
  discovered: readonly string[],
  scope: FileScope,
  mode: ScopeMode,
): string[] {
  const excluded = new Set(scope.excluded);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const file of [...discovered, ...scope.extra.filter(f => isCompatibleFile(f, mode))]) {
    if (excluded.has(file) || seen.has(file)) { continue; }
    seen.add(file);
    out.push(file);
  }
  return out;
}

/**
 * Feed manually added JSON files to Style Dictionary by appending them to the
 * base build's sources. Builds are returned untouched when there is nothing to
 * add. Themed builds do not receive them: a file added by hand has no theme.
 */
export function withExtraSources(
  builds: readonly SdBuild[],
  extra: readonly string[],
  workspaceRoot: string,
): SdBuild[] {
  const root = toGlobPath(workspaceRoot).replace(/\/$/, '');
  const files = extra
    .filter(f => isCompatibleFile(f, 'json'))
    .map(f => `${root}/${toPosix(f)}`);
  if (builds.length === 0 || files.length === 0) { return [...builds]; }
  const [base, ...rest] = builds;
  const source = [...base.source, ...files.filter(f => !base.source.includes(f))];
  return [{ ...base, source }, ...rest];
}

/** Drop the tokens declared in excluded files. */
export function dropExcludedTokens<T extends { file: string }>(
  tokens: readonly T[],
  scope: FileScope,
): T[] {
  if (scope.excluded.length === 0) { return [...tokens]; }
  const excluded = new Set(scope.excluded);
  return tokens.filter(t => !excluded.has(t.file));
}

// ── Column target file (VAR-126) ────────────────────────────────────────────

