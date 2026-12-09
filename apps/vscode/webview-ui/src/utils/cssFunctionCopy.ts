// Copy for the CSS function modal (VAR-219) and its menu entry.

import type { CssFunctionName } from '../../../src/lib/cssFunction';

export const cssFunctionCopy = {
  menuLabel:       'CSS function',
  menuDescription: 'A calc(), min(), max() or clamp() value with a connector for every argument.',
  title:           'New CSS Function',
  functionLabel:   'Function',
  nameLabel:       'Name',
  namePlaceholder: 'fluid-gap',
  nameTaken:       (name: string) => `${name} already exists.`,
  argumentsLabel:  'Arguments',
  valueLabel:      'Value',
  create:          'Create',
  cancel:          'Cancel',
  addArgument:     'Add argument',
  removeArgument:  'Remove last argument',
  operatorAfter:   (n: number) => `Operator after operand ${n}`,
  argumentField:   (label: string) => `${label} value`,
  /** One line under the picker: what the chosen function does. */
  about: {
    calc:  'Does arithmetic on lengths and numbers.',
    min:   'Takes the smallest of its arguments.',
    max:   'Takes the largest of its arguments.',
    clamp: 'Keeps a preferred value between a minimum and a maximum.',
  } satisfies Record<CssFunctionName, string>,
  /** Row labels, matching the card. */
  clampLabels:     ['minimum', 'preferred', 'maximum'],
  operand:         (n: number) => `operand ${n}`,
  argument:        (n: number) => `argument ${n}`,
  operatorSymbol:  { '+': '+', '-': '−', '*': '×', '/': '÷' } as Record<string, string>,
} as const;
