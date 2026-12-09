// The words the converter nodes and their menus use, in one place.
//
// Kept apart from the components so the wording can be reviewed and changed
// without touching them, and so it is tested rather than scattered.

import type { ConverterStatus, ConverterView } from '../../../src/lib/converters';

export const CONVERTER_LABEL = 'Set Reversal';
/** The line under the set a converter writes: where its steps come from. */
export const writtenByCaption = (v: Pick<ConverterView, 'kind' | 'detail'>): string =>
  (v.kind === 'generator' ? `→ ${v.detail}` : `${v.detail} (reversed)`);

/** Title of the column the converter nodes sit in — they belong to no single tier. */
export const CONVERTER_COLUMN_TITLE = 'Mixed';

export type StatusTone = 'ok' | 'warn' | 'muted';

/** What an unfinished converter is waiting for. */
const openEnds = {
  both:   'No sets attached',
  input:  'No input set',
  output: 'No output set',
} as const;

/** The same, for a generator, whose input is a seed token. */
const openGeneratorEnds = {
  both:   'No seed or set attached',
  input:  'No seed token',
  output: 'No output set',
} as const;

const steps = (n: number) => `${n} step${n === 1 ? '' : 's'}`;

/** The line under a node's name, or undefined when there is nothing to say (in sync). */
export function converterStatusLine(v: Pick<ConverterView, 'status' | 'drift' | 'cause' | 'live'> & Pick<Partial<ConverterView>, 'open' | 'kind' | 'loop'>): { text: string; tone: StatusTone } | undefined {
  // Said before anything else: whatever its state, it is not updated on its own.
  if (v.loop && v.status !== 'incomplete') { return { text: 'Loop · copies values', tone: 'warn' }; }
  switch (v.status) {
    case 'inSync':        return undefined;
    // A generator whose ends are both there: nothing to report until it can judge the set.
    case 'linked':        return undefined;
    case 'incomplete':    return { text: (v.kind === 'generator' ? openGeneratorEnds : openEnds)[v.open ?? 'both'], tone: 'muted' };
    case 'paused':        return { text: 'Paused · edited by hand', tone: 'muted' };
    case 'sourceMissing': return { text: v.kind === 'generator' ? 'Seed token not found' : 'Input set not found', tone: 'warn' };
    case 'targetMissing': return { text: 'Output set not found', tone: 'warn' };
    case 'drifted':
      return {
        text: v.cause === 'output' ? `Edited · ${steps(v.drift)} differ` : `Out of date · ${steps(v.drift)} to update`,
        tone: 'warn',
      };
  }
}

export const converterMenu = {
  header:  CONVERTER_LABEL,
  apply:   'Apply now',
  pause:   'Pause link',
  resume:  'Resume link',
  untrack: 'Untrack',
  applyHint:  (output: string) => `Rewrites ${output} from its input.`,
  resumeHint: (output: string) => `Rewrites ${output}, replacing the edits that paused it.`,
  /** A generated set follows its seed again, from the colour the seed has now. */
  resumeSeedHint: (output: string) => `Generates ${output} again from its seed when the seed changes.`,
} as const;

/** The "+" menu is where converters are made; dragging between connectors only joins sets. */
export const converterCreate = {
  header:      'Converters',
  label:       CONVERTER_LABEL,
  description: 'Reads the left of the two selected sets and writes the right one in the opposite step order.',
  emptyDescription: 'Adds a converter with no sets. Drag a set onto its connectors to say what it reads and what it writes. With two sets selected it starts attached to them.',
} as const;

/** Joining one set's diamond to another's: its members are linked in order. */
export const setLinkToast = {
  linked:   (n: number, from: string, to: string) => `Linked ${n} token${n === 1 ? '' : 's'} from ${from} to ${to}.`,
  partial:  (n: number, from: string, to: string, fromTotal: number, toTotal: number) =>
    `${from} has ${fromTotal} and ${to} has ${toTotal}, so the first ${n} were linked.`,
  type:     (from: string, to: string) => `Cannot connect a ${from} set to a ${to} set.`,
  primitive: `Primitive sets take no references. Connect into a set in a later column.`,
  empty:    `There are no tokens to link.`,
} as const;

export const converterToast = {
  untracked: (detail: string) => `Stopped tracking ${CONVERTER_LABEL} on ${detail}. Your files are unchanged.`,
  createdEmpty: 'Set Reversal added. Drag a set onto its left connector to read it and onto its right one to write it.',
  reads:     (set: string) => `${set} is what this ${CONVERTER_LABEL} reads now. Nothing is rewritten until you apply it.`,
  writes:    (set: string) => `${set} is what this ${CONVERTER_LABEL} writes now. Nothing is rewritten until you apply it.`,
  tookOutput: (set: string) => `${set} is now written by this ${CONVERTER_LABEL}. The one that wrote it has no output now.`,
  created:   (output: string) => `${CONVERTER_LABEL} added. It will rewrite ${output} when you apply it.`,
  sameSet:   `A set can't be reversed into itself. Connect it to a different set.`,
} as const;

export function statusTitle(status: ConverterStatus): string {
  return ({
    inSync: 'In sync', linked: 'Linked', drifted: 'Needs attention', paused: 'Paused', incomplete: 'Not attached',
    sourceMissing: 'Input missing', targetMissing: 'Output missing',
  } as const)[status];
}

/** Why a set cannot be generated from a seed token (VAR-33). */
export const generatorToast = {
  notColour:  'Only a colour token can seed a colour ramp.',
  setNotColour: 'A colour ramp can only be written into a colour set.',
  seedInSet:  'A set cannot be generated from one of its own tokens. Pick a seed outside it.',
  seedReadsSet: 'This token takes its colour from the set, so the set cannot be generated from it.',
} as const;
