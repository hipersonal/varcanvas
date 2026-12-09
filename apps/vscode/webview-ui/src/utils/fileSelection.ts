// VAR-78: the files list filters by any number of files at once.

/**
 * The selection after clicking `file` in the files list.
 *
 * A Ctrl/Cmd-click (`additive`) adds the file, or takes it out when it is
 * already in. A plain click selects that file alone — or clears the filter when
 * it already was the only one, which keeps click-again-to-deselect.
 */
export function nextFileSelection(prev: ReadonlySet<string>, file: string, additive: boolean): Set<string> {
  if (!additive) {
    return prev.size === 1 && prev.has(file) ? new Set() : new Set([file]);
  }
  const next = new Set(prev);
  if (next.has(file)) { next.delete(file); } else { next.add(file); }
  return next;
}

/** Status bar wording for the files being filtered on: a name for one, a count for more. */
export function selectedFilesLabel(files: ReadonlySet<string>): string | undefined {
  if (files.size === 0) { return undefined; }
  if (files.size > 1) { return `${files.size} files selected`; }
  const [only] = files;
  return only.split('/').pop();
}
