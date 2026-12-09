// Data for the fake, in two kinds: a closed subset of a real file, and small
// builders for the cases a real file does not happen to contain.

import raw from '../fixtures/varcanvas-subset.json';
import type { FakeCollection, FakeFigma, FakeVariable } from './fakeFigma';

interface FixtureVariable {
  id: string; name: string; collection: string; type: VariableResolvedDataType;
  values: Record<string, VariableValue>;
}

/**
 * 46 variables from this project's own design file (read with figma_execute),
 * with every alias target included: Tiers (light/dark) aliasing into Global,
 * single-mode Global / Spacing / Typography-Tokens / Microcopies, FLOAT, STRING,
 * TIMING and EASING. The uniform fields of the real file (scopes ALL_SCOPES,
 * empty descriptions, `remote: false`) are the fake's defaults.
 */
export function loadVarcanvasSubset(fake: FakeFigma): void {
  for (const c of raw.collections) { fake.variables.seedCollection(c); }
  for (const v of raw.variables as unknown as FixtureVariable[]) {
    fake.variables.seedVariable({ id: v.id, name: v.name, collectionId: v.collection, type: v.type, values: v.values });
  }
  fake.root.name = 'VarCanvas';
  fake.markOpened();
}

/** Ids worth naming in tests. */
export const ID = {
  tiers:         'VariableCollectionId:33:289',
  global:        'VariableCollectionId:60:729',
  light:         '33:0',
  dark:          '35:0',
  actionPrimary: 'VariableID:33:290',   // semantic, an alias that differs per mode
  brand500:      'VariableID:33:310',   // primitive aliasing Global in both modes
  blue500:       'VariableID:60:1447',  // a literal in Global
  brand50:       'VariableID:42:251',   // an alias in light, a literal in dark
  canvas:        'VariableID:58:701',   // semantic aliasing a primitive that aliases Global
  timing:        'VariableID:679:10196',
  easing:        'VariableID:679:10197',
} as const;

/** A two-mode collection, for cases the real subset has no room for. */
export function addCollection(fake: FakeFigma, name: string, modes: string[] = ['Mode 1']): FakeCollection {
  const c = fake.variables.createVariableCollection(name);
  const [first, ...rest] = modes;
  c.renameMode(c.defaultModeId, first);
  for (const m of rest) { c.addMode(m); }
  return c;
}

export function addVariable(
  fake: FakeFigma, collection: FakeCollection, name: string, type: VariableResolvedDataType, value?: VariableValue,
): FakeVariable {
  const v = fake.variables.createVariable(name, collection, type);
  if (value !== undefined) { for (const m of collection.modes) { v.setValueForMode(m.modeId, value); } }
  return v;
}
