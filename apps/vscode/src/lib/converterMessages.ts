// What the user is told after a Set Reversal is applied — in one place, and
// pure, so the wording is reviewed and tested rather than buried in the host.

import type { ReversalPlan } from './converterApply';

export interface Report {
  severity: 'success' | 'info' | 'warning' | 'error';
  message:  string;
}

/** Said when a converter on a loop is applied (see converterLoops.ts). */
const LOOP_NOTE = 'It is on a loop: its output feeds its own input. The values were copied instead of linked, and it will not update on its own.';

const steps = (n: number) => `${n} step${n === 1 ? '' : 's'}`;

/** `output` is how the set is named on the card, e.g. `color-primary`. */
export function describeReversal(
  plan: ReversalPlan, output: string, how: 'applied' | 'updated' = 'applied', mode: 'css' | 'json' = 'css',
): Report {
  if (plan.refused === 'noScope') {
    return { severity: 'error', message: `Set Reversal can't tell which block of ${output} to write. Nothing was changed.` };
  }
  const wrote = plan.updated.length + plan.created.length;
  const notes: string[] = [];
  if (plan.refused === 'nestedScope') {
    notes.push(`${output} is declared inside an @media query, so the steps it lacks were not added. Add them by hand and apply again.`);
  }
  if (plan.notFound.length > 0) {
    notes.push(mode === 'json'
      ? `${steps(plan.notFound.length)} of ${output} could not be rewritten: the token they should point at has no place in the token files.`
      : `${steps(plan.notFound.length)} of ${output} could not be rewritten because their declarations share a line with others. Give each its own line.`);
  }
  if (notes.length > 0) {
    return {
      severity: 'warning',
      message: `${wrote > 0 ? `Rewrote ${steps(wrote)} of ${output}. ` : ''}${notes.join(' ')}`,
    };
  }
  if (wrote === 0) { return { severity: 'info', message: `${output} already matches its Set Reversal.` }; }
  if (plan.copied) {
    return { severity: 'warning', message: `Set Reversal ${how}: ${steps(wrote)} of ${output} rewritten. ${LOOP_NOTE}` };
  }
  return { severity: 'success', message: `Set Reversal ${how}: ${steps(wrote)} of ${output} rewritten.` };
}

// ── Colour-ramp generator (VAR-33) ───────────────────────────────────────────

/** What the user is told when a seed token cannot be joined to a set. */
export const generatorRefusal = {
  notColour:  'Only a colour token can seed a colour ramp.',
  setNotColour: 'A colour ramp can only be written into a colour set.',
  seedInSet:  'A set cannot be generated from one of its own tokens. Pick a seed outside it.',
  noSet:      'Drop the seed on a set to generate it.',
  seedReadsSet: 'This token takes its colour from the set, so the set is not updated from it on its own.',
} as const;

/** Said when a converter is paused for rewriting its set again and again (see autoWriteGuard.ts). */
export const autoPaused = (set: string) =>
  `${set} kept being rewritten on its own, so its converter was paused. Check what feeds it, then resume it from its menu.`;
