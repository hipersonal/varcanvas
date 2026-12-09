// What the shades and spacing generators need to make an existing set again: its numbered members, each with
// its step and its current value, followed through links so an alias still yields a literal. Shared by the
// VS Code webview and the Figma plugin, so both open "Regenerate" on the same reading of a set.

import type { CollectionEntry, TokenEntry } from '../types';
import type { RegenerateTarget } from '../components/ColourRampModal';
import type { SpacingRegenerateTarget } from '../components/SpacingScaleModal';
import type { SpacingUnit } from './spacing';
import { resolveColor } from './tokenColor';

/** A length with its unit. A bare number is read as px: what a Figma number on a spacing set means. */
const NUMERIC_VALUE_RE = /^(-?[\d.]+)(px|rem|em)?$/;

/** The same var()-chain walk as resolveColor, for a length. */
export function resolveNumeric(
  tokenName: string,
  tokenMap: Map<string, TokenEntry>,
  depth = 0,
): { value: number; unit: SpacingUnit } | undefined {
  if (depth > 8) { return undefined; }
  const entry = tokenMap.get(tokenName);
  if (!entry) { return undefined; }
  const match = entry.rawValue.trim().match(NUMERIC_VALUE_RE);
  if (match) { return { value: Number(match[1]), unit: (match[2] ?? 'px') as SpacingUnit }; }
  if (entry.refs.length > 0) { return resolveNumeric(entry.refs[0], tokenMap, depth + 1); }
  return undefined;
}

/** The set's members that end in a step number (`--shade-brand-500`), in step order. */
function numbered<T>(coll: CollectionEntry, read: (t: TokenEntry) => T): Array<{ name: string; step: number } & T> {
  return coll.tokens
    .map(t => ({ name: t.name, step: Number(t.name.slice(coll.prefix.length + 1)), ...read(t) }))
    .filter(t => Number.isInteger(t.step))
    .sort((a, b) => a.step - b.step);
}

/** A colour set to regenerate; undefined for a set with no numbered member. */
export function rampTargetOf(coll: CollectionEntry, tokenMap: Map<string, TokenEntry>): RegenerateTarget | undefined {
  const tokens = numbered(coll, t => ({ hex: resolveColor(t.name, tokenMap) ?? '#000000' }));
  return tokens.length > 0 ? { prefix: coll.prefix, tokens } : undefined;
}

/** A spacing set to regenerate; undefined for a set with no numbered member. */
export function spacingTargetOf(coll: CollectionEntry, tokenMap: Map<string, TokenEntry>): SpacingRegenerateTarget | undefined {
  const tokens = numbered(coll, t => {
    const resolved = resolveNumeric(t.name, tokenMap);
    return { value: resolved?.value ?? 0, unit: resolved?.unit ?? 'px' as SpacingUnit };
  });
  return tokens.length > 0 ? { prefix: coll.prefix, tokens } : undefined;
}
