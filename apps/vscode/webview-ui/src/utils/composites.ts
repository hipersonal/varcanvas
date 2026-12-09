// Composite tokens on the canvas — one model for every composite type the
// canvas can draw per parameter: shadows (VAR-160), fonts (VAR-159), the CSS
// math functions (VAR-219) and colour modifiers (rgb(from …)).
//
// App asks `compositeOf(token)` and works through the model, so the canvas code
// (layout, edges, binding, editing) doesn't need to know which kind it is.

import {
  FONT_FIELDS, FONT_FIELD_LABELS, checkFontWeight, formatFont, parseFont, withFontField,
  type FontField, type FontValue,
} from '../../../src/lib/font';
import { refOf } from '../../../src/lib/shadow';
import {
  CALC_OPERATORS, argRole, argumentProblem, formatCssFunction, opRole, parseCssFunction, roleIndex, withArgument, withOperator,
  type CssFunction,
} from '../../../src/lib/cssFunction';
import {
  KEEP, MODIFIER_ROLES, formatColorModifier, modifierPart, modifierPartProblem, parseColorModifier, withModifierPart,
  type ColorModifier,
} from '../../../src/lib/colorModifier';
import { colorModifierCopy } from './colorModifierCopy';
import type { CompositePart } from '../components/CompositeNode';
import type { TokenEntry } from '../types';
import { shadowLayersOf, shadowPartCategory, shadowParts, shadowRefEdges, withShadowPart } from './shadowParts';
import type { SuggestKind } from './valueSuggestions';

type Category = 'color' | 'text' | 'spacing';
export type PartCheck = { ok: true; value: string } | { ok: false; reason: string };

export interface CompositeModel {
  dtcgType: 'shadow' | 'typography' | 'cssFunction' | 'colorModifier';
  parts: CompositePart[];
  /** Every (reference, part role) pair — one edge each. */
  refEdges: Array<{ ref: string; role: string }>;
  /** The token's new CSS value with one parameter replaced; null for a field the value can't hold. */
  withPart: (role: string, value: string) => string | null;
  /** A field kept beside the CSS value (a font's letterSpacing, JSON only). */
  isSideField: (role: string) => boolean;
  /** Validate and normalise a typed value (a font weight name becomes its number). */
  check: (role: string, value: string) => PartCheck;
  /** Whether a token of this display category may be bound to the parameter. */
  accepts: (role: string, category: Category | undefined) => boolean;
  /** What unbinding writes when the reference can't be resolved. */
  fallback: (role: string) => string;
  suggestKind: (role: string) => SuggestKind | null;
}

const OK = (value: string): PartCheck => ({ ok: true, value: value.trim() });

// ── Shadow ──────────────────────────────────────────────────────────────────

function shadowModel(token: Pick<TokenEntry, 'rawValue' | 'dtcgType'>): CompositeModel | null {
  const layers = shadowLayersOf(token);
  if (!layers) { return null; }
  return {
    dtcgType:    'shadow',
    parts:       shadowParts(layers),
    refEdges:    shadowRefEdges(layers),
    withPart:    (role, value) => withShadowPart(token.rawValue, role, value),
    isSideField: () => false,
    check:       (_role, value) => OK(value),
    accepts:     (role, category) => !category || !shadowPartCategory(role) || category === shadowPartCategory(role),
    fallback:    role => (shadowPartCategory(role) === 'color' ? 'transparent' : '0'),
    suggestKind: role => (shadowPartCategory(role) === 'color' ? 'color' : shadowPartCategory(role) ? 'length' : null),
  };
}

// ── Font ────────────────────────────────────────────────────────────────────

/** What CSS assumes for a field the author left out — shown, not written. */
const FONT_IMPLICIT: Partial<Record<FontField, string>> = {
  fontWeight: 'normal', lineHeight: 'normal', fontStyle: 'normal', letterSpacing: 'normal',
};

const FONT_FALLBACK: Record<FontField, string> = {
  fontFamily: 'sans-serif', fontSize: '16px', fontWeight: '400',
  lineHeight: 'normal', fontStyle: 'normal', letterSpacing: 'normal',
};

const FONT_SUGGEST: Record<FontField, SuggestKind> = {
  fontFamily: 'fontFamily', fontSize: 'fontSize', fontWeight: 'fontWeight',
  lineHeight: 'lineHeight', fontStyle: 'fontStyle', letterSpacing: 'length',
};

const isFontField = (role: string): role is FontField => (FONT_FIELDS as readonly string[]).includes(role);

export function fontOf(token: Pick<TokenEntry, 'rawValue' | 'dtcgType'>): FontValue | null {
  return token.dtcgType === 'typography' ? parseFont(token.rawValue) : null;
}

function fontModel(token: Pick<TokenEntry, 'rawValue' | 'dtcgType' | 'jsonFile' | 'compositeFields'>): CompositeModel | null {
  const font = fontOf(token);
  if (!font) { return null; }
  // letterSpacing only exists in JSON — the CSS `font` shorthand has no room for it.
  const fields = FONT_FIELDS.filter(f => f !== 'letterSpacing' || !!token.jsonFile);
  const valueOf = (f: FontField) => (f === 'letterSpacing' ? token.compositeFields?.letterSpacing : font[f]);

  const parts: CompositePart[] = fields.map(f => {
    const v   = valueOf(f);
    const ref = refOf(v);
    return { role: f, label: FONT_FIELD_LABELS[f], ...(ref ? { ref } : { value: v ?? FONT_IMPLICIT[f] ?? '' }) };
  });

  return {
    dtcgType: 'typography',
    parts,
    refEdges: fields.flatMap(f => { const ref = refOf(valueOf(f)); return ref ? [{ ref, role: f }] : []; }),
    withPart: (role, value) =>
      isFontField(role) && role !== 'letterSpacing' ? formatFont(withFontField(font, role, value)) : null,
    isSideField: role => role === 'letterSpacing',
    check: (role, value) => {
      const v = value.trim();
      if (role === 'fontWeight') { return v === '' ? OK(v) : checkFontWeight(v); }
      if (role === 'fontStyle' && v !== '' && !refOf(v) && !/^(normal|italic|oblique(\s+-?[\d.]+deg)?)$/i.test(v)) {
        return { ok: false, reason: `"${v}" is not a font style. Use normal, italic or oblique.` };
      }
      if ((role === 'fontSize' || role === 'fontFamily') && v === '') {
        return { ok: false, reason: `A font needs a ${role === 'fontSize' ? 'size' : 'family'}.` };
      }
      return OK(v);
    },
    // Font tokens show as text; a size or spacing can be either category.
    accepts: (role, category) => {
      if (!category) { return true; }
      if (role === 'fontSize' || role === 'lineHeight' || role === 'letterSpacing') { return category !== 'color'; }
      return category === 'text';
    },
    fallback:    role => (isFontField(role) ? FONT_FALLBACK[role] : ''),
    suggestKind: role => (isFontField(role) ? FONT_SUGGEST[role] : null),
  };
}

// ── CSS functions (VAR-219) ──────────────────────────────────────────────────

const CLAMP_LABELS = ['minimum', 'preferred', 'maximum'];

/** Row label of an argument: clamp names its three; the others number theirs. */
function argLabel(f: CssFunction, i: number): string {
  if (f.fn === 'clamp') { return CLAMP_LABELS[i]; }
  return `${f.fn === 'calc' ? 'operand' : 'argument'} ${i + 1}`;
}

export function cssFunctionOf(token: Pick<TokenEntry, 'rawValue'>): CssFunction | null {
  return parseCssFunction(token.rawValue);
}

function cssFunctionModel(token: Pick<TokenEntry, 'rawValue'>): CompositeModel | null {
  const f = cssFunctionOf(token);
  if (!f) { return null; }

  // Arguments and, in a calc, the operators between them, in reading order.
  const parts: CompositePart[] = f.args.flatMap((arg, i): CompositePart[] => {
    const ref = refOf(arg);
    const row: CompositePart = { role: argRole(i), label: argLabel(f, i), ...(ref ? { ref } : { value: arg }) };
    return i < f.ops.length ? [row, { role: opRole(i), label: 'operator', value: f.ops[i], literal: true }] : [row];
  });

  return {
    dtcgType: 'cssFunction',
    parts,
    refEdges: f.args.flatMap((arg, i) => { const ref = refOf(arg); return ref ? [{ ref, role: argRole(i) }] : []; }),
    withPart: (role, value) => {
      const at = roleIndex(role);
      const next = !at ? null : at.kind === 'arg' ? withArgument(f, at.index, value) : withOperator(f, at.index, value);
      return next ? formatCssFunction(next) : null;
    },
    isSideField: () => false,
    check: (role, value) => {
      const v = value.trim();
      if (roleIndex(role)?.kind === 'op') {
        return (CALC_OPERATORS as readonly string[]).includes(v) ? OK(v) : { ok: false, reason: 'An operator is one of + - * /.' };
      }
      const problem = argumentProblem(v);
      return problem ? { ok: false, reason: problem } : OK(v);
    },
    // A length, a percentage or a plain number: not a colour, and not a font or string.
    accepts: (role, category) => roleIndex(role)?.kind === 'arg' && (!category || category === 'spacing'),
    fallback:    role => (roleIndex(role)?.kind === 'op' ? '+' : '0px'),
    suggestKind: role => (roleIndex(role)?.kind === 'arg' ? 'length' : null),
  };
}

// ── Colour modifiers ─────────────────────────────────────────────────────────

export function colorModifierOf(token: Pick<TokenEntry, 'rawValue'>): ColorModifier | null {
  return parseColorModifier(token.rawValue);
}

function colorModifierModel(token: Pick<TokenEntry, 'rawValue'>): CompositeModel | null {
  const m = colorModifierOf(token);
  if (!m) { return null; }
  const parts: CompositePart[] = MODIFIER_ROLES.map(role => {
    const v = modifierPart(m, role);
    const ref = refOf(v);
    return { role, label: colorModifierCopy.rows[role], ...(ref ? { ref } : { value: v }) };
  });
  return {
    dtcgType: 'colorModifier',
    parts,
    refEdges: MODIFIER_ROLES.flatMap(role => { const ref = refOf(modifierPart(m, role)); return ref ? [{ ref, role }] : []; }),
    withPart: (role, value) => { const next = withModifierPart(m, role, value); return next ? formatColorModifier(next) : null; },
    isSideField: () => false,
    check: (role, value) => {
      const problem = (MODIFIER_ROLES as readonly string[]).includes(role) ? modifierPartProblem(role as typeof MODIFIER_ROLES[number], value) : undefined;
      return problem ? { ok: false, reason: problem } : OK(value);
    },
    // The colour takes a colour; a channel or the alpha takes a number.
    accepts: (role, category) => (!category ? true : role === 'from' ? category === 'color' : category === 'spacing'),
    // Unbinding a channel keeps the source's; unbinding the colour leaves nothing to show through.
    fallback:    role => (role === 'from' ? 'transparent' : (KEEP as Record<string, string>)[role] ?? role),
    suggestKind: role => (role === 'from' ? 'color' : null),
  };
}

// ── Dispatch ────────────────────────────────────────────────────────────────

/**
 * The composite model for a token drawn per parameter, or null for an
 * ordinary card. A pure alias (`var(--shadow-md)`) is ordinary: it has no
 * parameters of its own, only the one reference.
 */
export function compositeOf(
  token: Pick<TokenEntry, 'rawValue' | 'dtcgType' | 'jsonFile' | 'compositeFields'>,
): CompositeModel | null {
  return shadowModel(token) ?? fontModel(token) ?? cssFunctionModel(token) ?? colorModifierModel(token);
}
