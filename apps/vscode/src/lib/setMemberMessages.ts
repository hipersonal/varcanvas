// What deleting or unlinking a set member says back, kept in one place so the
// wording can change without touching the host.

export const setMemberMessage = {
  deleted: (name: string, inlined: number) => inlined === 0
    ? `Deleted ${name}.`
    : `Deleted ${name}. ${inlined} token${inlined === 1 ? '' : 's'} that used it now hold${inlined === 1 ? 's' : ''} its value instead.`,

  unlinked: (name: string, set: string) => `Took ${name} out of ${set}. It now sits under the set as a token of its own.`,

  /** Unlinked, but no declaration could be moved: it only leaves the set on the canvas. */
  unlinkedInPlace: (name: string, set: string) => `Took ${name} out of ${set}. Its declaration stays where it is.`,

  notFound: (name: string) => `${name} is no longer in the files, so nothing was changed. The canvas has been refreshed.`,

  /** Undo or redo of one of these found a file changed since. */
  stale: 'A file changed after this edit, so it was not undone. Undo it in the editor instead.',

  json: 'Deleting or unlinking a set member is not available in JSON projects yet.',
} as const;
