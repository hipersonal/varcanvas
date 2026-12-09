// The narrow slice of the Plugin API the plugin reads variables through.
//
// Both the real `figma.variables` and the test fake must satisfy these
// interfaces, and both are checked against the types in @figma/plugin-typings,
// so neither can drift from the other without a compile error. Members are
// `Pick`ed from the real types, never retyped.

export type VariableShape = Pick<
  Variable,
  'id' | 'name' | 'description' | 'hiddenFromPublishing' | 'remote' | 'variableCollectionId'
  | 'resolvedType' | 'valuesByMode' | 'scopes' | 'codeSyntax' | 'setValueForMode' | 'setVariableCodeSyntax' | 'remove'
  // Shared, not private, plugin data: private data needs a manifest `id`, which a development plugin has not got,
  // and belongs to that id, so what was kept during development would be lost when the plugin is published.
  | 'getSharedPluginData' | 'setSharedPluginData'
>;

export type CollectionShape = Pick<
  VariableCollection,
  'id' | 'name' | 'hiddenFromPublishing' | 'remote' | 'modes' | 'variableIds' | 'defaultModeId'
>;

/** What reading the file's variables needs. With `documentAccess: "dynamic-page"` only the async calls work. */
export interface VariablesReader {
  getLocalVariableCollectionsAsync(): Promise<CollectionShape[]>;
  getLocalVariablesAsync(): Promise<VariableShape[]>;
}

/** Compile-time only: the real API must be usable wherever a reader is. */
export const asReader = (api: VariablesAPI): VariablesReader => api;

/**
 * What writing variables needs, on top of reading them (VAR-210). As with the reader,
 * the real API and the test fake must both satisfy it. Members that take a variable
 * or a collection are given the same read-only `Pick`s the reader returns.
 */
export interface VariablesWriter extends VariablesReader {
  getVariableByIdAsync(id: string): Promise<VariableShape | null>;
  getVariableCollectionByIdAsync(id: string): Promise<CollectionShape | null>;
  createVariable(name: string, collection: CollectionShape, resolvedType: VariableResolvedDataType): VariableShape;
  createVariableCollection(name: string): CollectionShape;
  /** Does not check that the id exists: the error comes when the alias is set. */
  createVariableAliasByIdAsync(variableId: string): Promise<VariableAlias>;
}

/** Compile-time only: the real API must be usable wherever a writer is. */
export const asWriter = (api: VariablesAPI): VariablesWriter => api;
