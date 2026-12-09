// Copy for file groups in an Explicit column (VAR-127, VAR-128, VAR-170).

export const fileGroupCopy = {
  /** The group of sets whose members are declared in more than one file. */
  multipleFiles: 'multiple files',
  multipleFilesHint: 'These sets have members in more than one file. Drag them into one file to consolidate them.',

  collapse: (file: string) => `Collapse ${file}`,
  expand:   (file: string) => `Expand ${file}`,
  /** Under the chevron: what a click does, and what holding Ctrl or ⌘ does. */
  chevronHint: (collapsed: boolean) => `${collapsed ? 'Expand' : 'Collapse'} this file. Hold Ctrl or ⌘ to ${collapsed ? 'expand' : 'collapse'} every file in the column.`,

  /** "(2/4)": how many of the file's tokens are in this column, of how many it holds. */
  counterLabel: (inColumn: number, inFile: number) =>
    `${inColumn} of this file's ${inFile} token${inFile === 1 ? ' is' : 's are'} in this column`,
  tokensLabel: (n: number) => `${n} token${n === 1 ? '' : 's'}`,

  conflict: 'The @import chain of this file has a conflict.',

  /** A drop on the group of sets that span files: it is not a file to move into. */
  noMultiple: 'Sets with members in more than one file are not a file. Drop into a file\'s group instead.',
} as const;

/** What dropping onto a file says back, beyond what the host reports. */
export const fileGroupToast = {
  /** A drop on a folded group: the cards go into that file and the group opens. */
  opened: (file: string) => `Moved into ${file}.`,
} as const;
