import type { TokenEntry, CollectionEntry, TokenGraph } from '../types';

/**
 * Load fallback token graph from external JSON file.
 * This replaces hardcoded token definitions in App.tsx.
 */
export async function loadFallbackTokenGraph(): Promise<TokenGraph> {
  try {
    const response = await fetch('/tokens/fallback.json');
    if (!response.ok) {
      throw new Error(`Failed to load fallback tokens: ${response.statusText}`);
    }
    const data = await response.json();
    return transformRawTokenData(data);
  } catch (error) {
    console.error('Error loading fallback tokens, using minimal fallback:', error);
    return getMinimalFallback();
  }
}

/**
 * Transform raw token data from JSON into internal TokenEntry/CollectionEntry format.
 */
function transformRawTokenData(raw: any): TokenGraph {
  const tokens: TokenEntry[] = (raw.tokens || []).map((t: any) => ({
    name: t.name,
    rawValue: t.rawValue,
    refs: t.refs || [],
    file: t.file || 'tokens.css',
    level: t.level ?? 0,
    type: t.type as 'color' | 'spacing' | 'sizing' | undefined,
    ...(t.dtcgType ? { dtcgType: t.dtcgType as string } : {}),
  }));

  const collections: CollectionEntry[] = (raw.collections || []).map((c: any) => ({
    id: c.id,
    prefix: c.prefix,
    label: c.label,
    tokens: (c.tokens || []).map((t: any) => ({
      name: t.name,
      rawValue: t.rawValue,
      refs: t.refs || [],
      file: c.file || 'tokens.css',
      level: c.level ?? 0,
      type: t.type as 'color' | 'spacing' | 'sizing' | undefined,
      ...(t.dtcgType ? { dtcgType: t.dtcgType as string } : {}),
      ...(c.theme ? { theme: c.theme as string } : {}),
      ...(c.scope ? { selector: c.scope as string } : {}),
    })),
    type: c.type,
    level: c.level ?? 0,
    file: c.file || 'tokens.css',
    // VAR-168: one card per scope. Without these a light and a dark card of one
    // set are indistinguishable in the dev canvas.
    ...(c.scope ? { scope: c.scope as string } : {}),
    ...(c.theme ? { theme: c.theme as string } : {}),
    ...(c.scopeLabel ? { scopeLabel: c.scopeLabel as string } : {}),
  }));

  return {
    files:            raw.files || [],
    collections,
    tokens,
    tiers:            raw.tiers ?? { '0': 'Primitive', '1': 'Semantic', '2': 'Component' },
    tflowCollections: raw.tflowCollections ?? [],
    ...(raw.themes ? { themes: raw.themes as string[] } : {}),
    ...(raw.themeInfo ? { themeInfo: raw.themeInfo } : {}),
    ...(raw.defaultTheme ? { defaultTheme: raw.defaultTheme as string } : {}),
    ...(raw.converters ? { converters: raw.converters } : {}),
    ...(raw.imports ? { imports: raw.imports } : {}),
  };
}

/**
 * Minimal fallback if external tokens fail to load.
 * Ensures app remains functional even if tokens/fallback.json is missing.
 */
function getMinimalFallback(): TokenGraph {
  return {
    files:            ['tokens/colors.css', 'tokens/spacing.css'],
    collections:      [],
    tiers:            { '0': 'Primitive', '1': 'Semantic', '2': 'Component' },
    tflowCollections: [],
    tokens: [
      {
        name: '--color-blue-500',
        rawValue: '#005ccc',
        refs: [],
        file: 'tokens/colors.css',
        level: 0,
        type: 'color',
      },
      {
        name: '--space-8',
        rawValue: '8px',
        refs: [],
        file: 'tokens/spacing.css',
        level: 0,
        type: 'spacing',
      },
    ],
  };
}
