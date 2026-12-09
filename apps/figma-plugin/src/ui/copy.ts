// The words the plugin UI uses, in one place (see the project's copy library
// convention). Strings that come from the shared canvas live there, not here.

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const pluginCopy = {
  title:        'var(anvas',
  resizeWindow: 'Resize window',
  resizePanel:  'Resize panel',
  /** Shown when a search leaves nothing on the canvas. */
  noMatches:    'No variables match. Remove a keyword or a category to see more.',
  sample:       'Sample graph, shown outside Figma',
  outsideFigma: 'Previewing outside Figma',
  inFile:       (fileName: string) => `File: ${fileName}`,
  reading:      'Reading this file’s variables…',
  empty:        'This file has no variables yet. Create some in Figma and they will appear here.',
  readFailed:   (why: string) => `The variables could not be read: ${why}`,
  summary:      (n: number) => plural(n, 'variable', 'variables'),
  notes:        (n: number) => plural(n, 'note', 'notes'),
  /** Tooltip of the notes count: what could not be mapped, one per line. */
  notesTitle:   (lines: readonly string[]) => lines.join('\n'),

  // Columns (VAR-218): a column is a collection
  createToken:      'Create Token',
  createTokenIn:    (collection: string, where: 'top' | 'bottom') =>
    `Create a token at the ${where === 'top' ? 'top' : 'bottom'} of ${collection}`,
  createCollection: 'Create Collection',
  newCollectionTitle:       'New collection',
  collectionNameLabel:      'Name',
  collectionNamePlaceholder: 'Brand',

  // Help (the header's ? button): what the canvas does that a person would not find by looking
  helpTitle:        'How it works',
  helpClose:        'Got it',
  help: [
    ['Filter by type', 'Click a type in the sidebar to see only those variables. Hold ⌘ (Ctrl on Windows) and click to add more types.'],
    ['Search', 'Type a keyword and press Enter or a comma. A card stays if it matches any keyword.'],
    ['Move around', 'Hold Space and drag, or drag with the middle button, to pan. A plain drag selects the cards it crosses.'],
    ['Highlight Token Chain', 'Select a card and turn on the chain button (or press I) to fade everything it does not link to. Press I again to hide the faded cards. ⌥I locks the isolation.'],
    ['Link', 'Drag from one card’s connector to another’s. Hold ⌥ and select the × on a line to unlink.'],
    ['Edit', 'Select a name or a value to change it. Type a colour on a number, or a number on a colour, to change its type. Right-click a card to duplicate, remap or delete it.'],
    ['Generate', 'Use + to make a set of colour shades (transparent ones too), a spacing scale, or a colour made from another. Right-click a set to make it again.'],
  ] as ReadonlyArray<readonly [string, string]>,

  // Generators (VAR-46, VAR-183): what Figma has no way to make. The modals' own words are the shared ones.
  /** The + menu's header, when it was opened from a column. */
  createIn:            (collection: string) => `Create in ${collection}`,
  singleVariable:      'Single variable',
  singleVariableHint:  'A variable with a name and a value. The value (a colour, a number, text) sets its type.',
  /** Not the shared description: in Figma the result is a value, so it does not follow the source by itself. */
  modifierHint:        'A colour made from another with its opacity or red, green and blue changed, worked out in each mode. Figma keeps the colour it gives.',
  generateShades:      'Generate Colour Shades',
  generateShadesHint:  'Lighter and darker shades of one colour, transparent if you like, as a group of colour variables.',
  generateSpacing:     'Generate Spacing Set',
  generateSpacingHint: 'A scale of sizes (pseudo-Fibonacci, powers of two…) as a group of number variables.',
  /** A set's right-click menu. */
  regenerateShades:    (n: number) => `Regenerate shades (${plural(n, 'variable', 'variables')})`,
  regenerateSpacing:   (n: number) => `Regenerate spacing set (${plural(n, 'variable', 'variables')})`,

  // Editing (VAR-210)
  newVariable:      'New variable',
  newTitle:         'New variable',
  nameLabel:        'Name',
  /** A slash puts the variable in a group, as it does in Figma. */
  namePlaceholder:  'colors/brand-accent',
  valueLabel:       'Value',
  valuePlaceholder: '#1683ff, 16px, text, or → another variable',
  collectionLabel:  'Collection',
  create:           'Create',
  duplicate:        'Duplicate',
  delete:           'Delete',
  /** The context menu's section for what a variable is, and its submenu: the type to make the variable. */
  typeHeader:       'Type',
  remapAs:          'Remap as…',
  /** `name` is a variable's path, `collection/group/variable`. */
  deleteTitle:      (name: string) => `Delete ${name}?`,
  /** What a delete would leave: the variables that link to it, and that they will no longer have a value to follow. */
  deleteBody:       (names: readonly string[]) => {
    const shown = names.slice(0, 6).join(', ');
    const more = names.length > 6 ? ` and ${names.length - 6} more` : '';
    return `${plural(names.length, 'variable links', 'variables link')} to it: ${shown}${more}. They will be left linking to a variable that no longer exists. ⌘Z in Figma brings it back.`;
  },
} as const;
