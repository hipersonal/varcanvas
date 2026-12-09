// The live write-back probe (test/live/writeback.live.ts) is meant for real Figma, but it is code too: run
// against the fake it must pass, or a failure in Figma could be the probe's fault and not the plugin's.

import { describe, expect, it } from 'vitest';
import { run } from '../live/writeback.live';
import { FakeFigma } from '../support/fakeFigma';

describe('the live write-back probe', () => {
  it('passes against the fake, and cleans up after itself', async () => {
    const fake = new FakeFigma();
    (globalThis as { figma?: unknown }).figma = fake;
    try {
      const result = await run();
      expect(result.rows.filter(r => !r.ok)).toEqual([]);
      expect(result.passed).toBeGreaterThan(15);
      expect((await fake.variables.getLocalVariableCollectionsAsync()).some(c => c.name === '__live_probe__')).toBe(false);
    } finally {
      delete (globalThis as { figma?: unknown }).figma;
    }
  }, 30000);
});
