import { describe, expect, it } from 'vitest';
import { readSnapshot } from '../../src/main/variables/readSnapshot';
import { fingerprintSnapshot, type VariableSnapshot } from '../../src/shared/variableSnapshot';
import { FakeFigma } from '../support/fakeFigma';
import { addVariable, ID, loadVarcanvasSubset } from '../support/fixtures';

const open = async () => { const f = new FakeFigma(); loadVarcanvasSubset(f); return f; };
const fp = async (f: FakeFigma) => fingerprintSnapshot(await readSnapshot(f.variables));

describe('fingerprintSnapshot', () => {
  it('is the same for the same file, however many times it is read', async () => {
    const f = await open();
    expect(await fp(f)).toBe(await fp(f));
    expect(await fp(f)).toMatch(/^[0-9a-f]{8}$/);
  });

  it('does not depend on the order the API lists variables in', async () => {
    const snap = await readSnapshot((await open()).variables);
    const shuffled: VariableSnapshot = { ...snap, variables: [...snap.variables].reverse() };
    expect(fingerprintSnapshot(shuffled)).toBe(fingerprintSnapshot(snap));
  });

  describe('changes when anything that can show on the canvas changes', () => {
    it('a value', async () => {
      const f = await open(), before = await fp(f);
      (await f.variables.getVariableByIdAsync(ID.blue500))!.setValueForMode('60:0', { r: 0, g: 0, b: 1, a: 1 });
      expect(await fp(f)).not.toBe(before);
    });

    it('a name', async () => {
      const f = await open(), before = await fp(f);
      (await f.variables.getVariableByIdAsync(ID.blue500))!.name = 'blue-main';
      expect(await fp(f)).not.toBe(before);
    });

    it('where an alias points', async () => {
      const f = await open(), before = await fp(f);
      (await f.variables.getVariableByIdAsync(ID.actionPrimary))!.setValueForMode(ID.light, { type: 'VARIABLE_ALIAS', id: ID.canvas });
      expect(await fp(f)).not.toBe(before);
    });

    it('a variable added or removed', async () => {
      const f = await open(), before = await fp(f);
      const cols = await f.variables.getLocalVariableCollectionsAsync();
      const added = addVariable(f, cols[3], 'spacing-99', 'FLOAT', 99);
      const withNew = await fp(f);
      expect(withNew).not.toBe(before);
      added.remove();
      expect(await fp(f)).toBe(before);
    });

    it('a mode added or renamed', async () => {
      const f = await open(), before = await fp(f);
      const tiers = (await f.variables.getLocalVariableCollectionsAsync())[0];
      tiers.renameMode(ID.dark, 'night');
      expect(await fp(f)).not.toBe(before);
      tiers.renameMode(ID.dark, 'dark');
      expect(await fp(f)).toBe(before);
      tiers.addMode('high-contrast');
      expect(await fp(f)).not.toBe(before);
    });

    it('a description', async () => {
      const f = await open(), before = await fp(f);
      (await f.variables.getVariableByIdAsync(ID.blue500))!.description = 'the brand blue';
      expect(await fp(f)).not.toBe(before);
    });
  });

  it('is the same again once a change is undone', async () => {
    const f = await open(), before = await fp(f);
    const v = (await f.variables.getVariableByIdAsync(ID.blue500))!;
    const original = v.valuesByMode['60:0'];
    v.setValueForMode('60:0', { r: 1, g: 0, b: 0, a: 1 });
    v.setValueForMode('60:0', original as never);
    expect(await fp(f)).toBe(before);
  });
});
