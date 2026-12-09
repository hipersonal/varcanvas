import * as path from 'path';

/** The slice of `vscode.TextDocument` this needs — kept structural so it tests without VS Code. */
export interface OpenDoc {
  uri: { fsPath: string };
  isDirty: boolean;
  getText(): string;
}

/**
 * VAR-182: the text of `absPath` as it stands in an open editor with unsaved
 * changes, or undefined when there is none (read the file from disk instead).
 *
 * In CSS mode a canvas edit lands in the editor buffer and is not saved, so a
 * token created, renamed or edited there exists only in memory. Reading disk
 * alone lost it: the next action looked the token up, did not find it and
 * silently did nothing. A clean buffer matches disk, so only a dirty one wins.
 */
export function unsavedText(docs: readonly OpenDoc[], absPath: string): string | undefined {
  const target = path.resolve(absPath);
  const doc = docs.find(d => d.isDirty && path.resolve(d.uri.fsPath) === target);
  return doc?.getText();
}
