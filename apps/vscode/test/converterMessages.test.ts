import { describe, it, expect } from 'vitest';
import { describeReversal } from '../src/lib/converterMessages';
import type { ReversalPlan } from '../src/lib/converterApply';

const plan = (over: Partial<ReversalPlan> = {}): ReversalPlan =>
  ({ files: new Map(), updated: [], created: [], notFound: [], ...over });

describe('describeReversal', () => {
  it('reports a clean write', () => {
    expect(describeReversal(plan({ updated: ['a', 'b'], created: ['c'] }), 'color-primary'))
      .toEqual({ severity: 'success', message: 'Set Reversal applied: 3 steps of color-primary rewritten.' });
  });

  it('says "updated" when the link rewrote it on its own, and counts one step in the singular', () => {
    expect(describeReversal(plan({ updated: ['a'] }), 'x', 'updated').message).toBe('Set Reversal updated: 1 step of x rewritten.');
  });

  it('says so when there was nothing to do', () => {
    expect(describeReversal(plan(), 'x')).toMatchObject({ severity: 'info', message: 'x already matches its Set Reversal.' });
  });

  it('warns about declarations it cannot see, and still reports what it did write', () => {
    const out = describeReversal(plan({ updated: ['a'], notFound: ['b', 'c'] }), 'x');
    expect(out.severity).toBe('warning');
    expect(out.message).toContain('Rewrote 1 step of x.');
    expect(out.message).toContain('2 steps of x could not be rewritten');
  });

  it('explains an unresolved step differently for token files', () => {
    const out = describeReversal(plan({ notFound: ['a'] }), 'x', 'applied', 'json');
    expect(out.message).toContain('no place in the token files');
    expect(out.message).not.toContain('share a line');
  });

  it('warns about a nested scope without claiming success', () => {
    const out = describeReversal(plan({ refused: 'nestedScope' }), 'x');
    expect(out.severity).toBe('warning');
    expect(out.message).toContain('@media');
  });

  it('errors when no scope is known', () => {
    expect(describeReversal(plan({ refused: 'noScope' }), 'x').severity).toBe('error');
  });
});
