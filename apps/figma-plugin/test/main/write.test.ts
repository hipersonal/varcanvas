import { describe, expect, it } from 'vitest';
import type { Edit } from '../../src/shared/protocol';
import { fingerprintSnapshot } from '../../src/shared/variableSnapshot';
import { snapshotToGraph } from '../../src/shared/variablesToGraph';
import { applyEdit, type EditResult } from '../../src/main/variables/write';
import { readSnapshot } from '../../src/main/variables/readSnapshot';
import { FakeFigma } from '../support/fakeFigma';
import { addCollection, addVariable, ID, loadVarcanvasSubset } from '../support/fixtures';

const opened = () => { const f = new FakeFigma(); loadVarcanvasSubset(f); return f; };

/** Make an edit the way the router does: against the file as it is now. */
async function edit(f: FakeFigma, change: Edit): Promise<EditResult> {
  const snapshot = await readSnapshot(f.variables);
  return applyEdit(change, { variables: f.variables, snapshot, adapted: snapshotToGraph(snapshot), commitUndo: () => f.commitUndo() });
}
const print = async (f: FakeFigma) => fingerprintSnapshot(await readSnapshot(f.variables));
const variable = async (f: FakeFigma, id: string) => (await f.variables.getVariableByIdAsync(id))!;
const failure = (r: EditResult) => (r.ok ? '' : r.message);

const BLUE = '--blue-500', BRAND = '--tokenator-primitive-brand-500';
const ACTION = '--tokenator-semantic-surface-action-primary';
const SPACING = '--spacing-8', VERSION = '--Version';

describe('a value', () => {
  it('writes a colour, as hex in any of its forms and as rgb()', async () => {
    const f = opened();
    for (const [text, rgba] of [
      ['#ff0000', { r: 1, g: 0, b: 0, a: 1 }],
      ['#0f0', { r: 0, g: 1, b: 0, a: 1 }],
      ['#0000ff80', { r: 0, g: 0, b: 1, a: 128 / 255 }],
      ['rgb(255, 0, 255)', { r: 1, g: 0, b: 1, a: 1 }],
    ] as const) {
      expect(await edit(f, { kind: 'value', name: BLUE, value: text })).toEqual({ ok: true });
      const written = (await variable(f, ID.blue500)).valuesByMode['60:0'] as RGBA;
      expect(written.r).toBeCloseTo(rgba.r); expect(written.g).toBeCloseTo(rgba.g); expect(written.b).toBeCloseTo(rgba.b); expect(written.a).toBeCloseTo(rgba.a);
    }
  });

  it('writes a number, with or without px, and text, with or without quotes', async () => {
    const f = opened();
    await edit(f, { kind: 'value', name: SPACING, value: '12px' });
    expect((await variable(f, 'VariableID:127:1379')).valuesByMode['127:2']).toBe(12);
    await edit(f, { kind: 'value', name: SPACING, value: '2.5' });
    expect((await variable(f, 'VariableID:127:1379')).valuesByMode['127:2']).toBe(2.5);
    await edit(f, { kind: 'value', name: VERSION, value: '"v2.0"' });
    expect((await variable(f, 'VariableID:60:947')).valuesByMode['60:1']).toBe('v2.0');
    await edit(f, { kind: 'value', name: VERSION, value: 'v3' });
    expect((await variable(f, 'VariableID:60:947')).valuesByMode['60:1']).toBe('v3');
  });

  it('changes only the mode the card is drawn in', async () => {
    const f = opened();
    const before = (await variable(f, ID.actionPrimary)).valuesByMode;
    await edit(f, { kind: 'value', name: ACTION, theme: 'dark', value: '#123456' });
    const after = (await variable(f, ID.actionPrimary)).valuesByMode;
    expect(after[ID.light]).toEqual(before[ID.light]);
    expect(after[ID.dark]).not.toEqual(before[ID.dark]);
    expect((after[ID.dark] as RGBA).r).toBeCloseTo(0x12 / 255);
  });

  it('writes the base mode when the card names no theme', async () => {
    const f = opened();
    await edit(f, { kind: 'value', name: ACTION, value: '#123456' });
    expect(((await variable(f, ID.actionPrimary)).valuesByMode[ID.light] as RGBA).r).toBeCloseTo(0x12 / 255);
  });

  it('turns a value written var(--other) into a link to that variable', async () => {
    const f = opened();
    await edit(f, { kind: 'value', name: ACTION, theme: 'dark', value: `var(${BLUE})` });
    expect((await variable(f, ID.actionPrimary)).valuesByMode[ID.dark]).toEqual({ type: 'VARIABLE_ALIAS', id: ID.blue500 });
  });

  it('turns a value written → collection/group/variable into a link to that variable', async () => {
    const f = opened();
    await edit(f, { kind: 'value', name: ACTION, theme: 'dark', value: '→ Global/blue-500' });
    expect((await variable(f, ID.actionPrimary)).valuesByMode[ID.dark]).toEqual({ type: 'VARIABLE_ALIAS', id: ID.blue500 });
  });

  it('refuses a link to a path that is not in the file, and names it as it was typed', async () => {
    const f = opened();
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'value', name: ACTION, value: '→ Global/nope' }))).toMatch(/no variable called Global\/nope\b/i);
    expect(await print(f)).toBe(before);
  });

  it('names a variable by its path in what it says', async () => {
    const f = opened();
    expect(failure(await edit(f, { kind: 'value', name: BLUE, value: `var(${BLUE})` }))).toBe('Global/blue-500 cannot link to itself.');
  });

  it('is one step of Figma\'s undo', async () => {
    const f = opened();
    const before = await print(f);
    await edit(f, { kind: 'value', name: BLUE, value: '#ff0000' });
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });

  describe('is refused, with a message, and leaves the file as it was', () => {
    const refusals: Array<[string, Edit, RegExp]> = [
      ['text that is not a colour',        { kind: 'value', name: BLUE, value: 'blueish' },                 /colour is written/i],
      ['text that is not a number',        { kind: 'value', name: SPACING, value: 'wide' },                 /number is written/i],
      ['a variable that is not there',     { kind: 'value', name: '--nope', value: '#fff' },                /no variable called nope\b/i],
      ['a mode the variable does not have', { kind: 'value', name: BLUE, theme: 'dark', value: '#fff' },    /no “dark” mode/i],
      ['a link to a variable that is not there', { kind: 'value', name: ACTION, value: 'var(--nope)' },     /no variable called nope\b/i],
      ['a link between a colour and a number', { kind: 'value', name: ACTION, value: `var(${SPACING})` },   /colour and Spacing\/spacing-8 is a number/i],
      ['a link to itself',                 { kind: 'value', name: BLUE, value: `var(${BLUE})` },           /cannot link to itself/i],
      ['a variable that is not editable yet', { kind: 'value', name: '--Timing', value: '2' },             /cannot be edited here yet/i],
    ];
    for (const [what, change, why] of refusals) {
      it(what, async () => {
        const f = opened();
        const before = await print(f);
        const result = await edit(f, change);
        expect(result.ok).toBe(false);
        expect(failure(result)).toMatch(why);
        expect(await print(f)).toBe(before);
      });
    }

    it('a link that would close a loop, which Figma would drop without a word', async () => {
      const f = opened();
      // brand-500 aliases blue-500 in the file; linking blue-500 back to it closes a loop.
      const before = await print(f);
      const result = await edit(f, { kind: 'value', name: BLUE, value: `var(${BRAND})` });
      expect(failure(result)).toMatch(/loop|already depends/i);
      expect(await print(f)).toBe(before);
    });

    it('a variable from a library', async () => {
      const f = opened();
      (await variable(f, ID.blue500) as unknown as { remote: boolean }).remote = true;
      const before = await print(f);
      expect(failure(await edit(f, { kind: 'value', name: BLUE, value: '#fff' }))).toMatch(/comes from a library/i);
      expect(await print(f)).toBe(before);
    });

    it('and a refusal is not a step of the undo: undoing afterwards undoes the edit before it', async () => {
      const f = opened();
      const original = await print(f);
      await edit(f, { kind: 'value', name: BLUE, value: '#ff0000' });
      await edit(f, { kind: 'value', name: BLUE, value: 'blueish' });
      f.triggerUndo();
      expect(await print(f)).toBe(original);
    });
  });

  it('is not trusted until it is read back: a write Figma silently drops is reported', async () => {
    const f = opened();
    const blue = await variable(f, ID.blue500);
    blue.setValueForMode = () => { /* swallowed, as Figma does for a loop */ };
    const result = await edit(f, { kind: 'value', name: BLUE, value: '#00ff00' });
    expect(failure(result)).toMatch(/did not apply/i);
  });
});

describe('unlinking', () => {
  it('replaces a link with the value it resolves to, through a chain and into another collection', async () => {
    const f = opened();
    // brand-500 (Tiers) links blue-500 (Global): it keeps blue-500's colour.
    const blue = (await variable(f, ID.blue500)).valuesByMode['60:0'];
    expect(await edit(f, { kind: 'unlink', name: BRAND })).toEqual({ ok: true });
    expect((await variable(f, ID.brand500)).valuesByMode[ID.light]).toEqual(blue);
  });

  it('unlinks one mode and leaves the other linked', async () => {
    const f = opened();
    await edit(f, { kind: 'unlink', name: ACTION, theme: 'dark' });
    const v = (await variable(f, ID.actionPrimary)).valuesByMode;
    expect(v[ID.light]).toMatchObject({ type: 'VARIABLE_ALIAS' });
    expect(v[ID.dark]).not.toMatchObject({ type: 'VARIABLE_ALIAS' });
  });

  it('refuses a value that is not a link', async () => {
    const f = opened();
    expect(failure(await edit(f, { kind: 'unlink', name: BLUE }))).toMatch(/not linked/i);
  });

  it('is one undo step', async () => {
    const f = opened();
    const before = await print(f);
    await edit(f, { kind: 'unlink', name: BRAND });
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });
});

describe('renaming', () => {
  it('takes the path a card shows, and keeps the group it names', async () => {
    const f = opened();
    expect(await edit(f, { kind: 'rename', name: '--Menu-Core-filters-cat-color', newName: '--Microcopies/Menu/Core/filters-cat-tint' })).toEqual({ ok: true });
    expect((await variable(f, 'VariableID:60:956')).name).toBe('Menu/Core/filters-cat-tint');
  });

  it('takes what is typed, less the collection at its start, as the whole name', async () => {
    const f = opened();
    await edit(f, { kind: 'rename', name: '--Menu-Core-filters-cat-color', newName: '--tint' });
    expect((await variable(f, 'VariableID:60:956')).name).toBe('tint');
  });

  it('moves a variable to another group when the path says so', async () => {
    const f = opened();
    await edit(f, { kind: 'rename', name: BLUE, newName: '--Global/colors/blue' });
    expect((await variable(f, ID.blue500)).name).toBe('colors/blue');
  });

  it('renames a variable with no group as it is typed', async () => {
    const f = opened();
    await edit(f, { kind: 'rename', name: BLUE, newName: '--blue-main' });
    expect((await variable(f, ID.blue500)).name).toBe('blue-main');
  });

  it('keeps every link to it, since links point at ids', async () => {
    const f = opened();
    await edit(f, { kind: 'rename', name: BLUE, newName: '--blue-main' });
    expect((await variable(f, ID.brand500)).valuesByMode[ID.light]).toEqual({ type: 'VARIABLE_ALIAS', id: ID.blue500 });
    const graph = snapshotToGraph(await readSnapshot(f.variables)).graph;
    expect(graph.tokens.find(t => t.name === '--tokenator-primitive-brand-500' && t.theme === 'light')?.refs).toEqual(['--blue-main']);
  });

  it('refuses a name that is taken in the collection, and an empty one', async () => {
    const f = opened();
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'rename', name: BLUE, newName: '--Global/blue-700' }))).toMatch(/already a variable called Global\/blue-700/i);
    expect(failure(await edit(f, { kind: 'rename', name: BLUE, newName: '--' }))).toMatch(/give the variable a name/i);
    expect(await print(f)).toBe(before);
  });
});

describe('creating', () => {
  const global = 'Global';

  it('makes a variable with the value in every mode of its collection', async () => {
    const f = opened();
    expect(await edit(f, { kind: 'create', name: '--accent', value: '#ff00aa', collection: 'Tiers' })).toEqual({ ok: true });
    const made = (await f.variables.getLocalVariablesAsync()).find(v => v.name === 'accent')!;
    expect(made.resolvedType).toBe('COLOR');
    expect(Object.keys(made.valuesByMode).sort()).toEqual([ID.light, ID.dark].sort());
    expect((made.valuesByMode[ID.dark] as RGBA).r).toBe(1);
  });

  it('reads the type from the text: a colour, a number, text', async () => {
    const f = opened();
    await edit(f, { kind: 'create', name: 'size-x', value: '12px', collection: global });
    await edit(f, { kind: 'create', name: 'label-x', value: 'Hello', collection: global });
    const all = await f.variables.getLocalVariablesAsync();
    expect(all.find(v => v.name === 'size-x')).toMatchObject({ resolvedType: 'FLOAT' });
    expect(all.find(v => v.name === 'size-x')!.valuesByMode['60:0']).toBe(12);
    expect(all.find(v => v.name === 'label-x')).toMatchObject({ resolvedType: 'STRING' });
  });

  it('makes a link the type of what it links to, and puts it in the first collection when none is named', async () => {
    const f = opened();
    await edit(f, { kind: 'create', name: 'gap', value: `var(${SPACING})` });
    const made = (await f.variables.getLocalVariablesAsync()).find(v => v.name === 'gap')!;
    expect(made.resolvedType).toBe('FLOAT');
    expect(made.variableCollectionId).toBe(ID.tiers);
    expect(Object.values(made.valuesByMode).every(v => (v as VariableAlias).id === 'VariableID:127:1379')).toBe(true);
  });

  it('is one undo step', async () => {
    const f = opened();
    const before = await print(f);
    await edit(f, { kind: 'create', name: '--accent', value: '#ff00aa', collection: 'Tiers' });
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });

  it('is refused for a name in use, an empty name, a collection that is not there, and a bad value', async () => {
    const f = opened();
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'create', name: 'blue-500', value: '#fff', collection: global }))).toMatch(/already a variable called Global\/blue-500/i);
    expect(failure(await edit(f, { kind: 'create', name: '  ', value: '#fff' }))).toMatch(/give the variable a name/i);
    expect(failure(await edit(f, { kind: 'create', name: 'x', value: '#fff', collection: 'Nope' }))).toMatch(/no collection called Nope/i);
    expect(failure(await edit(f, { kind: 'create', name: 'x', value: 'var(--nope)' }))).toMatch(/no variable called nope\b/i);
    expect(await print(f)).toBe(before);
  });

  it('says to make a collection first when the file has none', async () => {
    const f = new FakeFigma();
    expect(failure(await edit(f, { kind: 'create', name: 'x', value: '#fff' }))).toMatch(/make one in Figma/i);
  });
});

describe('duplicating', () => {
  it('copies every mode\'s value, beside the original and in its group, named "copy"', async () => {
    const f = opened();
    expect(await edit(f, { kind: 'duplicate', name: ACTION })).toEqual({ ok: true });
    const all = await f.variables.getLocalVariablesAsync();
    const copy = all.find(v => v.name === 'tokenator/semantic/surface/action-primary copy')!;
    const original = all.find(v => v.id === ID.actionPrimary)!;
    expect(copy.id).not.toBe(original.id);
    expect(copy.valuesByMode).toEqual(original.valuesByMode);
    expect(copy.variableCollectionId).toBe(original.variableCollectionId);
  });

  it('numbers the copy when there already is one', async () => {
    const f = opened();
    await edit(f, { kind: 'duplicate', name: BLUE });
    await edit(f, { kind: 'duplicate', name: BLUE });
    const names = (await f.variables.getLocalVariablesAsync()).map(v => v.name);
    expect(names).toContain('blue-500 copy');
    expect(names).toContain('blue-500 copy 2');
  });

  it('is one undo step, and leaves the original alone', async () => {
    const f = opened();
    const before = await print(f);
    await edit(f, { kind: 'duplicate', name: BLUE });
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });
});

describe('deleting', () => {
  it('removes the variables, and undoing brings them all back at once', async () => {
    const f = opened();
    const before = await print(f);
    expect(await edit(f, { kind: 'delete', names: [BLUE, '--blue-700'] })).toEqual({ ok: true });
    const left = (await f.variables.getLocalVariablesAsync()).map(v => v.name);
    expect(left).not.toContain('blue-500');
    expect(left).not.toContain('blue-700');
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });

  it('leaves what linked to it linked to nothing, and the graph says so', async () => {
    const f = opened();
    await edit(f, { kind: 'delete', names: [BLUE] });
    const graph = snapshotToGraph(await readSnapshot(f.variables)).graph;
    expect(graph.diagnostics?.some(d => /aliases a variable that is not in this file/.test(d))).toBe(true);
  });

  it('ignores a name that is already gone, and refuses if all of them are', async () => {
    const f = opened();
    expect(await edit(f, { kind: 'delete', names: ['--nope', BLUE] })).toEqual({ ok: true });
    expect(failure(await edit(f, { kind: 'delete', names: ['--nope'] }))).toMatch(/none of those variables/i);
  });

  it('refuses all of them when one is from a library', async () => {
    const f = opened();
    (await variable(f, ID.blue500) as unknown as { remote: boolean }).remote = true;
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'delete', names: ['--blue-700', BLUE] }))).toMatch(/comes from a library/i);
    expect(await print(f)).toBe(before);
  });
});

describe('a file with a type the canvas cannot edit', () => {
  it('does not edit a true/false variable', async () => {
    const f = opened();
    addVariable(f, addCollection(f, 'Flags'), 'beta', 'BOOLEAN', true);
    expect(failure(await edit(f, { kind: 'value', name: '--beta', value: 'false' }))).toMatch(/true\/false variable/i);
  });
});

describe('a new collection', () => {
  it('is made empty, with one mode, and is still a column in the graph', async () => {
    const f = opened();
    expect(await edit(f, { kind: 'createCollection', name: 'Brand' })).toEqual({ ok: true });
    const made = (await f.variables.getLocalVariableCollectionsAsync()).find(c => c.name === 'Brand')!;
    expect(made.variableIds).toEqual([]);
    expect(made.modes).toHaveLength(1);
    expect(snapshotToGraph(await readSnapshot(f.variables)).graph.files).toContain('Brand');
  });

  it('can be the one a variable is then created in', async () => {
    const f = opened();
    await edit(f, { kind: 'createCollection', name: 'Brand' });
    expect(await edit(f, { kind: 'create', name: 'accent', value: '#ff0000', collection: 'Brand' })).toEqual({ ok: true });
    const made = (await f.variables.getLocalVariableCollectionsAsync()).find(c => c.name === 'Brand')!;
    expect(made.variableIds).toHaveLength(1);
  });

  it('is one undo step', async () => {
    const f = opened();
    const before = await print(f);
    await edit(f, { kind: 'createCollection', name: 'Brand' });
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });

  it('is the first collection of a file that has none', async () => {
    const f = new FakeFigma();
    expect(await edit(f, { kind: 'createCollection', name: ' First ' })).toEqual({ ok: true });
    expect((await f.variables.getLocalVariableCollectionsAsync()).map(c => c.name)).toEqual(['First']);
  });

  it('is refused without a name, or with the name of one that is there, and nothing changes', async () => {
    const f = opened();
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'createCollection', name: '   ' }))).toMatch(/name/i);
    const existing = (await f.variables.getLocalVariableCollectionsAsync())[0].name;
    expect(failure(await edit(f, { kind: 'createCollection', name: existing }))).toMatch(/already a collection/i);
    expect(await print(f)).toBe(before);
  });
});

describe('remapping', () => {
  /** The variable called `name` in a collection, as it is now. */
  const named = async (f: FakeFigma, collectionId: string, name: string) =>
    (await f.variables.getLocalVariablesAsync()).find(v => v.variableCollectionId === collectionId && v.name === name);
  const colour = (v: VariableValue | undefined) => v as RGBA;

  it('makes a variable of the new type in its place, with the same name, and the old one is gone', async () => {
    const f = opened();
    expect(await edit(f, { kind: 'remap', name: BLUE, to: 'FLOAT' })).toEqual({ ok: true });
    const made = await named(f, ID.global, 'blue-500');
    expect(made).toBeDefined();
    expect(made!.id).not.toBe(ID.blue500);
    expect(made!.resolvedType).toBe('FLOAT');
    expect(Object.values(made!.valuesByMode)).toEqual([0]);                 // a colour is not a number: the reset
    expect((await f.variables.getLocalVariablesAsync()).some(v => v.id === ID.blue500)).toBe(false);
  });

  it('is still the same card: the same name in the graph, now of the new type', async () => {
    const f = opened();
    await edit(f, { kind: 'remap', name: BLUE, to: 'STRING' });
    const graph = snapshotToGraph(await readSnapshot(f.variables)).graph;
    const card = graph.tokens.find(t => t.name === BLUE)!;
    expect(card.dtcgType).toBe('string');
    expect(graph.tokens.filter(t => t.name === BLUE)).toHaveLength(1);
  });

  it('keeps a value that reads as the new type, and resets one that does not', async () => {
    const f = new FakeFigma();
    const c = addCollection(f, 'Mixed');
    addVariable(f, c, 'hex-text', 'STRING', '#ff0000');
    addVariable(f, c, 'size-text', 'STRING', '12');
    addVariable(f, c, 'word', 'STRING', 'hello');
    addVariable(f, c, 'count', 'FLOAT', 8);
    addVariable(f, c, 'brand', 'COLOR', { r: 1, g: 0, b: 0, a: 1 });
    const value = async (name: string) => Object.values((await named(f, c.id, name))!.valuesByMode)[0];

    await edit(f, { kind: 'remap', name: '--hex-text', to: 'COLOR' });
    await edit(f, { kind: 'remap', name: '--size-text', to: 'FLOAT' });
    await edit(f, { kind: 'remap', name: '--word', to: 'FLOAT' });
    await edit(f, { kind: 'remap', name: '--count', to: 'STRING' });
    await edit(f, { kind: 'remap', name: '--brand', to: 'STRING' });

    expect(colour(await value('hex-text'))).toMatchObject({ r: 1, g: 0, b: 0 });
    expect(await value('size-text')).toBe(12);
    expect(await value('word')).toBe(0);
    expect(await value('count')).toBe('8');
    expect(await value('brand')).toBe('#ff0000');
  });

  it('treats each mode by itself', async () => {
    const f = new FakeFigma();
    const c = addCollection(f, 'Themed', ['Light', 'Dark']);
    const v = addVariable(f, c, 'accent', 'COLOR');
    const [light, dark] = c.modes.map(m => m.modeId);
    v.setValueForMode(light, { r: 1, g: 0, b: 0, a: 1 });
    v.setValueForMode(dark, { r: 0, g: 0, b: 1, a: 1 });
    await edit(f, { kind: 'remap', name: '--accent', to: 'STRING' });
    const made = (await named(f, c.id, 'accent'))!;
    expect(made.valuesByMode[light]).toBe('#ff0000');
    expect(made.valuesByMode[dark]).toBe('#0000ff');
  });

  it('keeps the description, what it is hidden from, and its code syntax, so it is the same variable to its readers', async () => {
    const f = new FakeFigma();
    const c = addCollection(f, 'Brand');
    const v = addVariable(f, c, 'accent', 'COLOR', { r: 0, g: 0, b: 0, a: 1 });
    v.description = 'The accent.'; v.hiddenFromPublishing = true; v.setVariableCodeSyntax('WEB', 'var(--accent)');
    v.scopes = ['ALL_FILLS'];
    await edit(f, { kind: 'remap', name: '--accent', to: 'FLOAT' });
    const made = (await named(f, c.id, 'accent'))!;
    expect(made.description).toBe('The accent.');
    expect(made.hiddenFromPublishing).toBe(true);
    expect(made.codeSyntax).toEqual({ WEB: 'var(--accent)' });
    expect(made.scopes).toEqual(['ALL_SCOPES']);    // a colour's scopes mean nothing to a number
  });

  it('keeps the group: a variable in a group is made in the same group', async () => {
    const f = new FakeFigma();
    const c = addCollection(f, 'Brand');
    addVariable(f, c, 'colors/accent/main', 'COLOR', { r: 0, g: 0, b: 0, a: 1 });
    await edit(f, { kind: 'remap', name: '--colors-accent-main', to: 'FLOAT' });
    expect((await named(f, c.id, 'colors/accent/main'))?.resolvedType).toBe('FLOAT');
  });

  it('leaves what linked to it with the value it had, since a link needs both to be the same type', async () => {
    const f = opened();
    const blue = (await variable(f, ID.blue500)).valuesByMode['60:0'] as RGBA;
    const linking = (await readSnapshot(f.variables)).variables
      .filter(v => Object.values(v.valuesByMode).some(x => (x as { id?: string }).id === ID.blue500));
    expect(linking.length).toBeGreaterThan(0);

    await edit(f, { kind: 'remap', name: BLUE, to: 'FLOAT' });

    for (const was of linking) {
      const now = await variable(f, was.id);
      expect(now.resolvedType).toBe('COLOR');
      for (const [modeId, value] of Object.entries(was.valuesByMode)) {
        if ((value as { id?: string }).id !== ID.blue500) { continue; }
        expect(colour(now.valuesByMode[modeId])).toMatchObject({ r: blue.r, g: blue.g, b: blue.b });   // the colour, no longer a link
      }
    }
    const graph = snapshotToGraph(await readSnapshot(f.variables)).graph;
    expect(graph.diagnostics?.some(d => /aliases a variable that is not in this file/.test(d))).toBe(false);
  });

  it('writes a link as the colour it resolved to', async () => {
    const f = new FakeFigma();
    const c = addCollection(f, 'Brand');
    const base = addVariable(f, c, 'base', 'COLOR', { r: 1, g: 0, b: 0, a: 1 });
    const alias = addVariable(f, c, 'accent', 'COLOR');
    alias.setValueForMode(c.defaultModeId, await f.variables.createVariableAliasByIdAsync(base.id));
    await edit(f, { kind: 'remap', name: '--base', to: 'STRING' });
    const accent = (await named(f, c.id, 'accent'))!;
    expect(accent.resolvedType).toBe('COLOR');
    expect(colour(accent.valuesByMode[c.defaultModeId])).toMatchObject({ r: 1, g: 0, b: 0 });
  });

  it('is one undo step, and undoing it brings the old variable back', async () => {
    const f = opened();
    const before = await print(f);
    await edit(f, { kind: 'remap', name: BLUE, to: 'FLOAT' });
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });

  it('puts everything back when Figma fails part-way', async () => {
    const f = opened();
    const before = await print(f);
    const create = f.variables.createVariable.bind(f.variables);
    f.variables.createVariable = (...args) => {
      const made = create(...args);
      made.setValueForMode = () => { throw new Error('boom'); };
      return made;
    };
    expect(failure(await edit(f, { kind: 'remap', name: BLUE, to: 'FLOAT' }))).toMatch(/Figma refused the change: boom/);
    expect(await print(f)).toBe(before);
  });

  it('does nothing to a variable that is already that type', async () => {
    const f = opened();
    const before = await print(f);
    expect(await edit(f, { kind: 'remap', name: BLUE, to: 'COLOR' })).toEqual({ ok: true });
    expect(await print(f)).toBe(before);
  });

  it('is refused for a variable that is not there, and for one from a library', async () => {
    const f = opened();
    expect(failure(await edit(f, { kind: 'remap', name: '--nope', to: 'FLOAT' }))).toMatch(/no variable called nope\b/i);
    (await variable(f, ID.blue500) as unknown as { remote: boolean }).remote = true;
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'remap', name: BLUE, to: 'FLOAT' }))).toMatch(/comes from a library/i);
    expect(await print(f)).toBe(before);
  });
});

describe('a value that is of another type', () => {
  const typeOf = async (f: FakeFigma, id: string) => (await f.variables.getLocalVariablesAsync()).find(v => v.name === id)?.resolvedType;

  it('changes the type of a number to a colour when a colour is typed on it', async () => {
    const f = opened();
    expect(await edit(f, { kind: 'value', name: SPACING, value: '#ff0000' })).toEqual({ ok: true });
    const made = (await f.variables.getLocalVariablesAsync()).find(v => v.name === 'spacing-8')!;
    expect(made.resolvedType).toBe('COLOR');
    expect(made.id).not.toBe('VariableID:127:1379');
    expect((Object.values(made.valuesByMode)[0] as RGBA).r).toBe(1);
  });

  it('changes a colour to a number, and to text when the text is quoted', async () => {
    const f = opened();
    await edit(f, { kind: 'value', name: BLUE, value: '16px' });
    expect(await typeOf(f, 'blue-500')).toBe('FLOAT');
    await edit(f, { kind: 'value', name: BLUE, value: '"sky"' });
    expect(await typeOf(f, 'blue-500')).toBe('STRING');
    expect(Object.values((await f.variables.getLocalVariablesAsync()).find(v => v.name === 'blue-500')!.valuesByMode)[0]).toBe('sky');
  });

  it('writes what was typed in the mode it was typed in, and the same in the others, which have no value that fits', async () => {
    const f = new FakeFigma();
    const c = addCollection(f, 'Themed', ['Light', 'Dark']);
    addVariable(f, c, 'gap', 'FLOAT', 4);
    const [light, dark] = c.modes.map(m => m.modeId);
    await edit(f, { kind: 'value', name: '--gap', theme: 'Dark', value: '#00ff00' });
    const made = (await f.variables.getLocalVariablesAsync()).find(v => v.name === 'gap')!;
    expect(made.resolvedType).toBe('COLOR');
    expect((made.valuesByMode[dark] as RGBA).g).toBe(1);
    expect((made.valuesByMode[light] as RGBA).g).toBe(1);
  });

  it('does not, for words: a typo is an error, and the type stays', async () => {
    const f = opened();
    const before = await print(f);
    expect(failure(await edit(f, { kind: 'value', name: SPACING, value: 'wide' }))).toMatch(/number is written/i);
    expect(failure(await edit(f, { kind: 'value', name: BLUE, value: 'blueish' }))).toMatch(/colour is written/i);
    expect(await print(f)).toBe(before);
  });

  it('does not, for text: anything is text, so a colour typed on it is only text', async () => {
    const f = opened();
    await edit(f, { kind: 'value', name: VERSION, value: '#ff0000' });
    const v = (await f.variables.getLocalVariablesAsync()).find(x => x.name === 'Version')!;
    expect(v.resolvedType).toBe('STRING');
    expect(v.id).toBe('VariableID:60:947');
  });

  it('is one undo step', async () => {
    const f = opened();
    const before = await print(f);
    await edit(f, { kind: 'value', name: SPACING, value: '#ff0000' });
    f.triggerUndo();
    expect(await print(f)).toBe(before);
  });
});
