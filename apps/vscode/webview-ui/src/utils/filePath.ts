// Folder-path display for file lists (VAR-76), shared by the sidebar's FILES list
// and the FilesManager modal so the two never disagree about how a file is shown.

/**
 * Three-state folder-path display, cycled by a toggle button: 'none' (just the
 * file name), 'short' (immediate parent folder only, prefixed with '../' to
 * signal there's more above it), 'long' (the full workspace-relative path).
 */
export type PathDisplay = 'none' | 'short' | 'long';

export const PATH_DISPLAY_CYCLE: Record<PathDisplay, PathDisplay> = { none: 'short', short: 'long', long: 'none' };

export const PATH_DISPLAY_LABEL: Record<PathDisplay, string> = {
  none:  'Show short folder path',
  short: 'Show full folder path',
  long:  'Hide folder path',
};

export function displayPath(file: string, mode: PathDisplay): string {
  const parts = file.split('/');
  const base  = parts[parts.length - 1] ?? file;
  if (mode === 'long') { return file; }
  if (mode === 'none' || parts.length <= 1) { return base; }
  return `../${parts[parts.length - 2]}/${base}`;
}

/**
 * The folder a file lives in, workspace-relative and slash-prefixed (VAR-81) —
 * `design-system/tokens/primitives/color.json` → `/design-system/tokens/primitives`.
 * A root-level file (no folder) is `/`.
 *
 * Used for `columnTargetPath`: which folder a column's tokens currently come
 * from, not which file — a column can hold tokens from several files, and a
 * folder is what stays stable if a single-file column later splits into a
 * per-token file each (VAR-74).
 */
export function folderPath(file: string): string {
  const idx = file.lastIndexOf('/');
  return idx === -1 ? '/' : `/${file.slice(0, idx)}`;
}
