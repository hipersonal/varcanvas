// Webview mirror of src/tokenParser.ts inference — keeps optimistic local
// state (type, refs) consistent with what the extension will compute on the
// next re-parse. Update BOTH places when the rules change.

import type { TokenEntry } from '../types';

const VAR_REF_RE = /var\(\s*(--[\w-]+)/g;

/** Extract every var(--name) reference from a CSS value. */
export function extractRefs(value: string): string[] {
  const refs: string[] = [];
  let m: RegExpExecArray | null;
  VAR_REF_RE.lastIndex = 0;
  while ((m = VAR_REF_RE.exec(value)) !== null) {
    refs.push(m[1]);
  }
  return refs;
}

/**
 * Infer a token's category. Value-based rules win — editing a value
 * re-categorises the token; name patterns are the fallback for refs and
 * composite values.
 */
export function inferTokenType(name: string, value: string): 'color' | 'text' | 'spacing' | undefined {
  const n = name.toLowerCase();
  const v = value.trim();

  if (/^#[0-9a-f]{3,8}$/i.test(v) || /^rgba?\(|^hsla?\(/.test(v) || v === 'transparent')
    return 'color';
  if (/^-?[\d.]+(px|rem|em|ex|ch|vw|vh|vmin|vmax|pt|pc|%)$/.test(v))
    return 'spacing';
  if (/\b(sans-serif|serif|monospace|cursive|fantasy|system-ui)\s*$/.test(v))
    return 'text';

  if (/color|colour|bg|background|fill|shadow|border|surface|foreground|on-|palette|tint|shade|hue|primary|secondary|accent|brand|canvas|overlay/.test(n))
    return 'color';
  if (/font|text|typography|typeface|letter|line-height|weight|family/.test(n))
    return 'text';
  if (/spacing|space|gap|margin|padding|inset|indent|offset/.test(n))
    return 'spacing';
  return undefined;
}

// ── Linking (TOK-36) ───────────────────────────────────────────────────────

/**
 * Whether a token of type `source` may be linked to one of type `target`
 * (TOK-36): a colour only goes to a colour. Numerical (`spacing`) and font
 * (`text`) tokens link to each other, in either direction — a font size is a
 * number, and a font token routinely takes one. A token with no known type
 * links to anything.
 */
export function canLinkTypes(source: string | undefined, target: string | undefined): boolean {
  if (!source || !target || source === target) { return true; }
  return source !== 'color' && target !== 'color';
}

// ── Type resolution (follows refs to the primitive) ────────────────────────
// See src/tokenParser.ts's resolveType/computeTypes for the full rationale:
// a token that's just `var(--something)` carries no value signal, so its
// name-based fallback guess (above) is often wrong — it should instead
// inherit the type of the primitive its reference chain ultimately points to.

/** Resolve a token's true display type by following refs down to the primitive. */
export function resolveType(
  name: string,
  allTokens: Map<string, TokenEntry>,
  visiting: Set<string> = new Set(),
): 'color' | 'text' | 'spacing' | undefined {
  const token = allTokens.get(name);
  if (!token) return undefined;
  if (token.refs.length === 0 || visiting.has(name)) return token.type;
  visiting.add(name);
  const resolved = resolveType(token.refs[0], allTokens, visiting);
  visiting.delete(name);
  return resolved ?? token.type;
}
