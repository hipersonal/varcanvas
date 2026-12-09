import { GENERATOR_KEY, PLUGIN_DATA_NAMESPACE, type SnapCollection, type SnapValue, type SnapVariable, type VariableSnapshot } from '../../shared/variableSnapshot';
import type { VariableShape, VariablesReader } from './api';

/** A deep copy through JSON, so nothing live (a getter, a frozen proxy) leaks into the snapshot. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * How var(anvas made a variable, if it did. Only ever extra: if Figma will not hand it over, the variable is
 * read without it, never the file not at all.
 */
function recipeOf(v: VariableShape): string {
  try { return v.getSharedPluginData(PLUGIN_DATA_NAMESPACE, GENERATOR_KEY); } catch { return ''; }
}

/**
 * Read every local collection and variable into a plain snapshot. Two calls,
 * both async (the synchronous forms throw under `documentAccess: "dynamic-page"`).
 */
export async function readSnapshot(api: VariablesReader): Promise<VariableSnapshot> {
  const [collections, variables] = await Promise.all([
    api.getLocalVariableCollectionsAsync(),
    api.getLocalVariablesAsync(),
  ]);
  return {
    collections: collections.map((c): SnapCollection => ({
      id: c.id, name: c.name, defaultModeId: c.defaultModeId,
      modes: c.modes.map(m => ({ modeId: m.modeId, name: m.name })),
      variableIds: [...c.variableIds],
      remote: c.remote, hiddenFromPublishing: c.hiddenFromPublishing,
    })),
    variables: variables.map((v): SnapVariable => {
      const generator = recipeOf(v);
      return {
        id: v.id, name: v.name, collectionId: v.variableCollectionId,
        resolvedType: v.resolvedType,
        valuesByMode: plain(v.valuesByMode) as Record<string, SnapValue>,
        scopes: [...v.scopes],
        codeSyntax: { ...v.codeSyntax } as Record<string, string>,
        description: v.description,
        remote: v.remote, hiddenFromPublishing: v.hiddenFromPublishing,
        ...(generator ? { generator } : {}),
      };
    }),
  };
}
