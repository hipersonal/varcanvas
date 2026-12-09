// Which colour a token stands for, following var() references through the
// token map. Pure, so the column layout can ask whether a collection draws a
// shade strip without importing the canvas.

import type { TokenEntry } from '../types';
import { applyColorModifier, parseColorModifier, type ColorModifier } from '../../../src/lib/colorModifier';
import { hexOfRgba, rgbaOf } from './color';

/** A colour written out in full. A colour modifier, `rgb(from …)`, is worked out instead (see modifiedColor). */
export function isColor(value: string): boolean {
  const v = value.trim();
  return /^#([0-9a-f]{3,8})$/i.test(v) || (/^rgba?\(/i.test(v) && !/^rgba?\(\s*from\s/i.test(v));
}

/**
 * The colour a modifier gives, as hex: its source colour resolved through the map, then
 * its channels applied, each of which may read a token too. Undefined when the source
 * isn't a colour or a channel can't be worked out.
 */
export function modifiedColor(m: ColorModifier, tokenMap: Map<string, TokenEntry>, depth = 0): string | undefined {
  if (depth > 8) { return undefined; }
  const ref = /^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/.exec(m.from.trim())?.[1];
  const source = ref ? resolveColor(ref, tokenMap, depth + 1) : m.from;
  const rgba = source ? rgbaOf(source) : undefined;
  if (!rgba) { return undefined; }
  const out = applyColorModifier(m, rgba, name => tokenMap.get(name)?.rawValue);
  return out ? hexOfRgba(out) : undefined;
}

/**
 * Colour of a token the card already holds (VAR-168).
 *
 * A themed card carries its own member entries — the dark ramp's values, not
 * the base ones — so its swatches must come from THOSE, not from a global map
 * keyed by name, which only knows one value per name. References still resolve
 * through the map, since a ref names a token rather than a value.
 */
export function resolveEntryColor(
  entry: TokenEntry,
  tokenMap: Map<string, TokenEntry>,
): string | undefined {
  if (isColor(entry.rawValue)) { return entry.rawValue.trim(); }
  const m = parseColorModifier(entry.rawValue);
  if (m) { return modifiedColor(m, tokenMap, 1); }
  if (entry.refs.length > 0) { return resolveColor(entry.refs[0], tokenMap, 1); }
  return undefined;
}

export function resolveColor(
  tokenName: string,
  tokenMap: Map<string, TokenEntry>,
  depth = 0,
): string | undefined {
  if (depth > 8) { return undefined; }
  const entry = tokenMap.get(tokenName);
  if (!entry) { return undefined; }
  if (isColor(entry.rawValue)) { return entry.rawValue.trim(); }
  const m = parseColorModifier(entry.rawValue);
  if (m) { return modifiedColor(m, tokenMap, depth + 1); }
  if (entry.refs.length > 0) {
    return resolveColor(entry.refs[0], tokenMap, depth + 1);
  }
  return undefined;
}
