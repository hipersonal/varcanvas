// What the plugin says when an edit cannot be made, and about the ones it can (VAR-210).
// In one place, like the UI's own copy, so the wording is reviewed together.

const typeWord = (resolvedType: string): string => ({
  COLOR: 'colour', FLOAT: 'number', STRING: 'text', BOOLEAN: 'true/false', TIMING: 'timing', EASING: 'easing',
} as Record<string, string>)[resolvedType] ?? resolvedType.toLowerCase();

/** Variables are named the way Figma names them in a message: without the CSS dashes the plugin keeps inside. */
const shown = (name: string): string => name.replace(/^--/, '');

export const editCopy = {
  noSuchVariable: (name: string) => `There is no variable called ${shown(name)}. It may have been renamed or deleted in Figma.`,
  library:        (name: string) => `${shown(name)} comes from a library, so it cannot be changed here.`,
  noMode:         (name: string, theme: string) => `${shown(name)} has no “${theme}” mode.`,
  notEditable:    (name: string, resolvedType: string) => `${shown(name)} is a ${typeWord(resolvedType)} variable, which cannot be edited here yet.`,
  needsSameType:  (name: string, type: string, target: string, targetType: string) =>
    `${shown(name)} is a ${typeWord(type)} and ${shown(target)} is a ${typeWord(targetType)}. A link needs both to be the same.`,
  linksToItself:  (name: string) => `${shown(name)} cannot link to itself.`,
  makesALoop:     (name: string, target: string) => `${shown(target)} already depends on ${shown(name)}, so linking them would make a loop.`,
  notApplied:     (name: string) => `Figma did not apply the change to ${shown(name)}. The file is as it was.`,
  figmaRefused:   (why: string) => `Figma refused the change: ${why}`,
  nothingToUnlink: (name: string) => `${shown(name)} is not linked to another variable.`,
  noValueToKeep:  (name: string) => `${shown(name)} links to something that has no value to keep, so it was left linked.`,
  nameTaken:      (name: string) => `There is already a variable called ${shown(name)} in that collection.`,
  nameEmpty:      'Give the variable a name.',
  collectionNameEmpty: 'Give the collection a name.',
  collectionNameTaken: (name: string) => `There is already a collection called ${shown(name)}.`,
  noCollection:   'There is no collection to put it in. Make one in Figma’s variables panel first.',
  noCollectionNamed: (name: string) => `There is no collection called ${shown(name)}.`,
  noValue:        (name: string, theme: string) => `${shown(name)} has no value in “${theme}” to change.`,
  nothingToDelete: 'None of those variables is in the file any more.',
  setNameEmpty:   'Give the set a name.',
  /** A set's steps must all be one type: all colours, or all numbers. */
  setMixedTypes:  'The set’s steps are not all of one type, so it was not made.',
  noSetMembers:   (prefix: string) => `There are no numbered variables under ${shown(prefix)} to make again.`,
  modifierUnreadable: 'That colour modifier could not be read, so nothing was made.',
  modifierNotColour:  (name: string) => `${shown(name)} is not a colour, so a colour cannot be made from it.`,
  /** A channel the modifier could not work out in one of the modes. */
  modifierNoValue:    (name: string, mode: string) => `${shown(name)} has no colour in “${mode}” to make it from.`,
} as const;
