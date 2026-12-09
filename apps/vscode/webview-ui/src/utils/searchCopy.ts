// The words the search field uses, in one place.

export const searchCopy = {
  placeholder:      'Filter tokens by name…',
  placeholderChips: 'Add keywords for combined filtering…',
  removeChip:       (chip: string) => `Remove "${chip}"`,
  clearChips:       'Clear all keywords',
} as const;
