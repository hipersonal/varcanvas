// What a drop that moves tokens says back (VAR-170). Every outcome is reported — the
// old silent "nothing to write" return is how a no-op became invisible — and kept in
// one place so the wording can change without touching the host.

import type { MoveRefusal } from './moveTokens';

export const moveMessage = {
  /** The file changed after the canvas drew it, so the drop was not applied. */
  stale: 'A file changed after the canvas drew it, so nothing was moved. The canvas has been refreshed. Try the drop again.',

  refused: {
    missing: 'A token to move is no longer where the canvas had it, so nothing was moved. The canvas has been refreshed.',
    // scope:   'A token cannot be dropped into a different theme or scope from the one it is declared in. Nothing was moved.',
    scope:   'Moving token to a different theme, file or scope is not supported for now, please do it manually. Nothing was moved.',
  } satisfies Record<MoveRefusal, string>,

  /** A JSON project names a token by its path, so a move cannot leave its group. */
  refusedJson: 'In a JSON project a token\'s name is its path, so it can only move within its own group. Nothing was moved.',

  /** Dropped inside its own file: the lines were permuted in place. */
  reordered: (files: number) => `Token order written to ${files} file${files === 1 ? '' : 's'}.`,

  moved: (count: number, file: string) => `Moved ${count} token${count === 1 ? '' : 's'} to ${file}.`,

  /** A moved token is also declared elsewhere (a theme); only the base declaration moves. */
  themedStay: 'Their themed declarations stay in their own files.',

  loadOrder: (names: readonly string[], file: string) =>
    `${names.length === 1 ? names[0] : `${names.length} tokens`} now load${names.length === 1 ? 's' : ''} after something that uses ${names.length === 1 ? 'it' : 'them'}, because ${file} comes later in the load order.`,
} as const;
