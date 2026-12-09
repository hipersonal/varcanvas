import { describe, expect, it } from 'vitest';
import { FakeFigma } from '../support/fakeFigma';
import { ID, loadVarcanvasSubset } from '../support/fixtures';

// Figma's own undo is how the plugin undoes. What it relies on was OBSERVED in a
// scratch file on 2026-10-19 (docs/undo-probe.md); these tests pin it, so the
// fake cannot drift from it. Only "nothing committed at all" is still a guess.

const open = () => { const f = new FakeFigma(); loadVarcanvasSubset(f); return f; };
const value = async (f: FakeFigma) => (await f.variables.getVariableByIdAsync(ID.blue500))!.valuesByMode['60:0'];
const set = async (f: FakeFigma, r: number) =>
  (await f.variables.getVariableByIdAsync(ID.blue500))!.setValueForMode('60:0', { r, g: 0, b: 0, a: 1 });
const exists = async (f: FakeFigma, id: string) => (await f.variables.getLocalVariablesAsync()).some(v => v.id === id);

describe('FakeFigma undo (observed)', () => {
  it('reverts one committed edit at a time', async () => {
    const f = open();
    const original = await value(f);
    await set(f, 0.1); f.commitUndo();
    await set(f, 0.2); f.commitUndo();
    f.triggerUndo();
    expect(await value(f)).toMatchObject({ r: 0.1 });
    f.triggerUndo();
    expect(await value(f)).toEqual(original);
  });

  it('treats several writes closed by one commit as one step: a value and a rename undo together', async () => {
    const f = open();
    await set(f, 0.1); f.commitUndo();
    await set(f, 0.2);
    (await f.variables.getVariableByIdAsync(ID.blue500))!.name = 'renamed';
    f.commitUndo();
    f.triggerUndo();
    expect(await value(f)).toMatchObject({ r: 0.1 });
    expect((await f.variables.getVariableByIdAsync(ID.blue500))!.name).toBe('blue-500');
  });

  it('OVERSHOOTS when writes are pending: they go with the last committed step. So never undo with anything uncommitted', async () => {
    const f = open();
    await set(f, 0.1); f.commitUndo();
    await set(f, 0.2); f.commitUndo();
    await set(f, 0.9);               // pending
    f.triggerUndo();
    expect(await value(f)).toMatchObject({ r: 0.1 });   // not 0.2
  });

  it('undoes a create', async () => {
    const f = open();
    const cols = await f.variables.getLocalVariableCollectionsAsync();
    const made = f.variables.createVariable('new', cols[3], 'FLOAT');
    f.commitUndo();
    expect(await exists(f, made.id)).toBe(true);
    f.triggerUndo();
    expect(await exists(f, made.id)).toBe(false);
  });

  it('undoes a delete with the ORIGINAL id, so an alias to it works again', async () => {
    const f = open();
    f.commitUndo();
    const target = (await f.variables.getVariableByIdAsync(ID.brand500))!;
    const aliaser = (await f.variables.getVariableByIdAsync(ID.actionPrimary))!;
    expect(aliaser.valuesByMode[ID.light]).toEqual({ type: 'VARIABLE_ALIAS', id: ID.brand500 });
    target.remove(); f.commitUndo();
    expect(await exists(f, ID.brand500)).toBe(false);
    f.triggerUndo();
    expect(await exists(f, ID.brand500)).toBe(true);
    expect((await f.variables.getVariableByIdAsync(ID.brand500))!.id).toBe(ID.brand500);
    expect((await f.variables.getVariableByIdAsync(ID.actionPrimary))!.valuesByMode[ID.light]).toEqual({ type: 'VARIABLE_ALIAS', id: ID.brand500 });
  });

  it('does nothing when there is nothing to undo', async () => {
    const f = open();
    const before = await value(f);
    f.triggerUndo();
    expect(await value(f)).toEqual(before);
  });

  it('leaves handles taken before the undo stale, so code must re-read', async () => {
    const f = open();
    const handle = (await f.variables.getVariableByIdAsync(ID.blue500))!;
    await set(f, 0.9); f.commitUndo();
    f.triggerUndo();
    expect(handle.valuesByMode['60:0']).toMatchObject({ r: 0.9 });
    expect((await f.variables.getVariableByIdAsync(ID.blue500))!.valuesByMode['60:0']).not.toMatchObject({ r: 0.9 });
  });

  it('ASSUMED: with writes pending and nothing ever committed, an undo goes back to how the file was opened', async () => {
    const f = open();
    const original = await value(f);
    await set(f, 0.1); await set(f, 0.2);
    f.triggerUndo();
    expect(await value(f)).toEqual(original);
  });
});
