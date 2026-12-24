// How the token readers spell paths: with forward slashes, on every OS.
//
// Style Dictionary's globs need it (on Windows a `\` in a glob escapes the next
// character), and workspace-relative paths are saved in the sidecar, which
// travels between machines. No fs, no vscode. `path` can be swapped for
// `path.win32`, so the Windows behaviour is testable anywhere.

import * as path from 'path';

export const toPosix = (p: string): string => p.replace(/\\/g, '/');

/** A Windows path respelled for a glob. Anything else is left alone: in a posix glob `\` is an escape. */
export const toGlobPath = (p: string): string => (/^(?:[A-Za-z]:|\\\\)/.test(p) ? toPosix(p) : p);

/** The root of a forward-slash path: `/`, `C:/` or `//server/share/`. Empty for a relative one. */
export function rootOf(p: string): string {
  return /^(?:[A-Za-z]:\/|\/\/[^/]+\/[^/]+\/?|\/)/.exec(p)?.[0] ?? '';
}

/**
 * `file` relative to the workspace root, or `file` itself when it lies outside.
 * Glob's `posix` option, which Style Dictionary sets, returns a Windows drive
 * path as `//?/C:/…`; that prefix would make it look like another volume.
 */
export function toWorkspaceRelative(
  file: string,
  workspaceRoot: string,
  impl: Pick<typeof path, 'relative' | 'isAbsolute' | 'sep'> = path,
): string {
  const plain = file.replace(/^[\\/]{2}\?[\\/](?=[A-Za-z]:)/, '');
  const rel = impl.relative(workspaceRoot, plain);
  const out = rel.startsWith('..') || impl.isAbsolute(rel) ? plain : rel;
  return impl.sep === '\\' ? toPosix(out) : out;
}
