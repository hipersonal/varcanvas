import { describe, expect, it } from 'vitest';
import { readSnapshot } from '../../src/main/variables/readSnapshot';
import { isAlias } from '../../src/shared/variableSnapshot';
import { FakeFigma } from '../support/fakeFigma';
import { addCollection, addVariable, ID, loadVarcanvasSubset } from '../support/fixtures';

const real = async () => { const f = new FakeFigma(); loadVarcanvasSubset(f); return { f, snap: await readSnapshot(f.variables) }; };

describe('readSnapshot — the real file\'s subset', () => {
  it('reads every collection and variable', async () => {
    const { snap } = await real();
    expect(snap.collections.map(c => c.name)).toEqual(['Tiers', 'Global', 'Microcopies', 'Spacing', 'Typography-Tokens']);
    expect(snap.variables).toHaveLength(46);
    const tiers = snap.collections[0];
    expect(tiers.modes.map(m => m.name)).toEqual(['light', 'dark']);
    expect(tiers.variableIds).toHaveLength(snap.variables.filter(v => v.collectionId === tiers.id).length);
  });

  it('keeps the types a four-type model would miss, without throwing', async () => {
    const { snap } = await real();
    expect(new Set(snap.variables.map(v => v.resolvedType))).toEqual(new Set(['COLOR', 'FLOAT', 'STRING', 'TIMING', 'EASING']));
    const easing = snap.variables.find(v => v.id === ID.easing)!;
    expect(easing.valuesByMode[ID.light]).toMatchObject({ type: 'CUSTOM_CUBIC_BEZIER' });
  });

  it('keeps an alias that differs per mode, and a mode that is a literal beside one that is an alias', async () => {
    const { snap } = await real();
    const ap = snap.variables.find(v => v.id === ID.actionPrimary)!;
    expect(ap.valuesByMode[ID.light]).toEqual({ type: 'VARIABLE_ALIAS', id: ID.brand500 });
    expect(ap.valuesByMode[ID.dark]).not.toEqual(ap.valuesByMode[ID.light]);
    const b50 = snap.variables.find(v => v.id === ID.brand50)!;
    expect(isAlias(b50.valuesByMode[ID.light])).toBe(true);
    expect(isAlias(b50.valuesByMode[ID.dark])).toBe(false);
  });

  it('has a value in every mode of its collection, and every alias resolves inside the subset', async () => {
    const { snap } = await real();
    const ids = new Set(snap.variables.map(v => v.id));
    for (const v of snap.variables) {
      const col = snap.collections.find(c => c.id === v.collectionId)!;
      expect(Object.keys(v.valuesByMode).sort(), v.name).toEqual(col.modes.map(m => m.modeId).sort());
      for (const val of Object.values(v.valuesByMode)) { if (isAlias(val)) { expect(ids.has(val.id), `${v.name} -> ${val.id}`).toBe(true); } }
    }
  });

  it('is plain data: it survives a JSON round trip unchanged', async () => {
    const { snap } = await real();
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
  });

  it('is a copy: later edits to the file do not change a snapshot already taken', async () => {
    const { f, snap } = await real();
    const before = JSON.stringify(snap);
    const v = (await f.variables.getVariableByIdAsync(ID.blue500))!;
    v.name = 'renamed';
    v.setValueForMode('60:0', { r: 1, g: 1, b: 1, a: 1 });
    expect(JSON.stringify(snap)).toBe(before);
  });
});

describe('readSnapshot — cases the real subset has no room for', () => {
  it('reads a BOOLEAN, a remote flag and a code syntax', async () => {
    const f = new FakeFigma();
    const c = addCollection(f, 'C');
    const b = addVariable(f, c, 'flag', 'BOOLEAN', true);
    (b.codeSyntax as Record<string, string>).WEB = 'var(--flag)';
    const snap = await readSnapshot(f.variables);
    expect(snap.variables[0]).toMatchObject({ resolvedType: 'BOOLEAN', remote: false, codeSyntax: { WEB: 'var(--flag)' } });
    expect(Object.values(snap.variables[0].valuesByMode)).toEqual([true]);
  });

  it('reads an empty file', async () => {
    expect(await readSnapshot(new FakeFigma().variables)).toEqual({ collections: [], variables: [] });
  });
});
