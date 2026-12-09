// A file of any size, in the shape `readSnapshot` produces, for measuring (see bench/).
// Three tiers like a real design system: primitives (one mode, literals), semantic
// (light/dark, aliasing primitives) and component (light/dark, aliasing semantic).

import type { SnapCollection, SnapValue, SnapVariable, VariableSnapshot } from '../../src/shared/variableSnapshot';

const shade = (i: number): SnapValue => ({ r: (i % 255) / 255, g: ((i * 7) % 255) / 255, b: ((i * 13) % 255) / 255, a: 1 });

function collection(id: string, name: string, modes: string[]): SnapCollection {
  return {
    id, name, defaultModeId: `${id}:m0`, variableIds: [], remote: false, hiddenFromPublishing: false,
    modes: modes.map((m, i) => ({ modeId: `${id}:m${i}`, name: m })),
  };
}

function variable(c: SnapCollection, n: number, name: string, resolvedType: string, value: (modeIndex: number) => SnapValue): SnapVariable {
  const id = `VariableID:${c.id}:${n}`;
  c.variableIds.push(id);
  return {
    id, name, collectionId: c.id, resolvedType,
    valuesByMode: Object.fromEntries(c.modes.map((m, i) => [m.modeId, value(i)])),
    scopes: ['ALL_SCOPES'], codeSyntax: {}, description: '', remote: false, hiddenFromPublishing: false,
  };
}

/**
 * About `size` variables: half primitives in ramps (a fifth of them numbers), a quarter semantic in groups,
 * a quarter component, each of its own name so they draw as single cards.
 */
export function syntheticSnapshot(size: number): VariableSnapshot {
  const prim = collection('prim', 'Primitives', ['Value']);
  const sem = collection('sem', 'Semantic', ['Light', 'Dark']);
  const comp = collection('comp', 'Components', ['Light', 'Dark']);
  const variables: SnapVariable[] = [];

  const nPrim = Math.ceil(size / 2), nSem = Math.ceil(size / 4), nComp = size - nPrim - nSem;
  for (let i = 0; i < nPrim; i++) {
    const isNumber = i % 5 === 4;
    variables.push(variable(prim, i, `${isNumber ? 'spacing' : `color/ramp-${Math.floor(i / 10)}`}/${i}`, isNumber ? 'FLOAT' : 'COLOR', () => (isNumber ? i : shade(i))));
  }
  const prims = variables.filter(v => v.resolvedType === 'COLOR');
  for (let i = 0; i < nSem; i++) {
    variables.push(variable(sem, i, `surface/${i}`, 'COLOR', m => ({ type: 'VARIABLE_ALIAS', id: prims[(i * 3 + m) % prims.length].id })));
  }
  const sems = variables.filter(v => v.collectionId === 'sem');
  for (let i = 0; i < nComp; i++) {
    variables.push(variable(comp, i, `button-${i}/bg`, 'COLOR', () => ({ type: 'VARIABLE_ALIAS', id: sems[i % Math.max(sems.length, 1)].id })));
  }
  return { collections: [prim, sem, comp], variables };
}
