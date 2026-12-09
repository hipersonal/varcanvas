// Shadow tokens on the canvas (VAR-160): a token whose value parses as a
// box-shadow is drawn as a CompositeNode, one row per parameter, and every
// var() in it becomes an edge onto the row it feeds.
//
// The parser is shared with the extension host by path — see src/lib/shadow.ts.

import {
  SHADOW_FIELDS, SHADOW_FIELD_LABELS, formatShadow, parseShadow, parseShadowPartRole,
  refOf, shadowPartRole, withShadowField, type ShadowField, type ShadowLayer,
} from '../../../src/lib/shadow';
import type { CompositePart } from '../components/CompositeNode';
import type { TokenEntry } from '../types';

/** What CSS assumes for a parameter the author left out — shown, not written. */
const IMPLICIT: Partial<Record<ShadowField, string>> = { blur: '0', spread: '0', color: 'currentColor' };

/**
 * The layers of a shadow token, or null when the token is not drawn as a
 * composite. A pure alias (`var(--shadow-md)`) stays an ordinary card: it
 * has no parameters of its own, only the one reference.
 */
export function shadowLayersOf(token: Pick<TokenEntry, 'rawValue' | 'dtcgType'>): ShadowLayer[] | null {
  if (token.dtcgType !== 'shadow') { return null; }
  return parseShadow(token.rawValue);
}

/** One row per parameter, per layer. Several layers are told apart by a `layer N ·` prefix. */
export function shadowParts(layers: ShadowLayer[]): CompositePart[] {
  const multi = layers.length > 1;
  const parts: CompositePart[] = [];
  layers.forEach((layer, i) => {
    const prefix = multi ? `layer ${i + 1} · ` : '';
    for (const field of SHADOW_FIELDS) {
      const v   = layer[field];
      const ref = refOf(v);
      parts.push({
        role:  shadowPartRole(i, field),
        label: prefix + SHADOW_FIELD_LABELS[field],
        ...(ref ? { ref } : { value: v ?? IMPLICIT[field] ?? '' }),
      });
    }
    if (layer.inset) {
      parts.push({ role: shadowPartRole(i, 'inset'), label: `${prefix}inset`, value: 'true' });
    }
  });
  return parts;
}

/** Every (reference, part role) pair — one edge each. */
export function shadowRefEdges(layers: ShadowLayer[]): Array<{ ref: string; role: string }> {
  const out: Array<{ ref: string; role: string }> = [];
  layers.forEach((layer, i) => {
    for (const field of SHADOW_FIELDS) {
      const ref = refOf(layer[field]);
      if (ref) { out.push({ ref, role: shadowPartRole(i, field) }); }
    }
  });
  return out;
}

/** The token's new value with one parameter replaced; null when the role doesn't fit. */
export function withShadowPart(rawValue: string, role: string, value: string): string | null {
  const layers = parseShadow(rawValue);
  const at     = parseShadowPartRole(role);
  if (!layers || !at || at.layer >= layers.length) { return null; }
  return formatShadow(withShadowField(layers, at.layer, at.field, value));
}

/** Which display category a parameter accepts, for the connect-time type check (TOK-36). */
export function shadowPartCategory(role: string): 'color' | 'spacing' | null {
  const at = parseShadowPartRole(role);
  if (!at || at.field === 'inset') { return null; }
  return at.field === 'color' ? 'color' : 'spacing';
}
