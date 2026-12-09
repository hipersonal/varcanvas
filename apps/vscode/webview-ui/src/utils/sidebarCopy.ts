// The words the sidebar's collapse controls use, in one place.

export const sidebarCopy = {
  collapse:      'Collapse sidebar',
  expand:        'Expand sidebar',
  resize:        'Resize sidebar',
  collapseFiles: 'Collapse files',
  expandFiles:   'Expand files',
  /** The tooltip of the files counter: how many of the files are selected. */
  filesSelected: (selected: number, total: number) =>
    selected === 0
      ? `No file selected: all ${total} ${total === 1 ? 'file shows' : 'files show'}`
      : `${selected} of ${total} ${total === 1 ? 'file' : 'files'} selected`,
} as const;
