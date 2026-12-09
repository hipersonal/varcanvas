// "Remap as…": what each category a token can be moved to stands for.
//
// A category is a row of the sidebar's Categories filter, and a token's category is
// its DTCG `$type` (see webview-ui/src/utils/categories.ts). So remapping is choosing
// the `$type`, and a value that is valid for it. Categories that are not a type of
// token — the colour sets, which group tokens, and selectors — are not here.
//
// Pure: no vscode, no fs.

import { inferDtcgType, type DtcgType } from './dtcgType';
import { fontToDtcg, parseFont } from './font';
import { parseShadow, shadowToDtcg } from './shadow';

export const REMAP_CATEGORIES = [
  'color', 'numerical', 'spacing', 'timing', 'font', 'string', 'composite', 'effects', 'animation', 'boolean',
] as const;

export type RemapCategory = typeof REMAP_CATEGORIES[number];

/** A category from a saved or received value. The old "Text" remap was the string type. */
export function normaliseRemapCategory(raw: unknown): RemapCategory | undefined {
  if (raw === 'text') { return 'string'; }
  return REMAP_CATEGORIES.find(c => c === raw);
}

interface Spec { dtcgType: DtcgType | 'boolean'; reset: string }

const SPECS: Record<RemapCategory, Spec> = {
  color:     { dtcgType: 'color',       reset: 'transparent' },
  numerical: { dtcgType: 'number',      reset: '0' },
  spacing:   { dtcgType: 'dimension',   reset: '0px' },
  timing:    { dtcgType: 'duration',    reset: '0ms' },
  font:      { dtcgType: 'fontFamily',  reset: 'sans-serif' },
  string:    { dtcgType: 'string',      reset: '"Text"' },
  composite: { dtcgType: 'typography',  reset: '16px/1.5 sans-serif' },
  effects:   { dtcgType: 'shadow',      reset: '0px 0px 0px 0px transparent' },
  animation: { dtcgType: 'cubicBezier', reset: 'cubic-bezier(0.25, 0.1, 0.25, 1)' },
  boolean:   { dtcgType: 'boolean',     reset: 'true' },
};

/** The `$type` a category stands for, and a value (as CSS text) that is valid for it. */
export function remapSpec(category: RemapCategory): { dtcgType: string; reset: string } {
  return SPECS[category];
}

/**
 * The canvas display category of a remapped token (swatch and text treatment). Most
 * categories have none: a number, a duration or a boolean is not drawn any differently.
 */
export function remapDisplayType(category: RemapCategory): 'color' | 'text' | 'spacing' | undefined {
  switch (category) {
    case 'color':   return 'color';
    case 'spacing': return 'spacing';
    case 'font': case 'string': case 'composite': return 'text';
    default:        return undefined;
  }
}

/** The reset value as it is written to a DTCG file: composites are objects, not CSS text. */
export function remapJsonValue(category: RemapCategory): unknown {
  const { reset } = SPECS[category];
  if (category === 'effects')   { return shadowToDtcg(parseShadow(reset)!, () => undefined); }
  if (category === 'composite') { return fontToDtcg(parseFont(reset)!, () => undefined); }
  switch (category) {
    case 'numerical': return Number(reset);
    case 'boolean':   return true;
    case 'string':    return 'Text';
    case 'animation': return [0.25, 0.1, 0.25, 1];
    default:          return reset;
  }
}

/**
 * Whether `value` is already valid for the category, so remapping can keep it.
 * Anything else — including a `var()` reference, which takes its type from what it
 * points at — is replaced by the category's reset value.
 */
export function valueFitsCategory(category: RemapCategory, name: string, value: string): boolean {
  const v = value.trim();
  if (category === 'boolean') { return v === 'true' || v === 'false'; }
  if (category === 'string')  { return /^(["'])[\s\S]*\1$/.test(v); }
  const inferred = inferDtcgType(name, v);
  if (category === 'font')      { return inferred === 'fontFamily' || inferred === 'fontWeight'; }
  if (category === 'numerical') { return inferred === 'number' || inferred === 'fontWeight'; }
  return inferred === SPECS[category].dtcgType;
}
