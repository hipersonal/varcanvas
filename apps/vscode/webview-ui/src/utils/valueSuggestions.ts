// What a value field can autocomplete to (VAR-159 decision, 2026-09-27): the
// CSS and DTCG keywords the field accepts, plus the tokens it could reference,
// offered as `var(--name)`. Keywords the model refuses (bolder, inherit…) are
// never offered.

import {
  DTCG_FONT_WEIGHTS, FONT_STYLE_KEYWORDS, GENERIC_FAMILIES,
} from '../../../src/lib/font';
import type { TokenEntry } from '../types';

export interface Suggestion {
  /** Text that replaces the word being typed. */
  insert: string;
  /** Right-hand hint: what a name stands for, or a referenced token's value. */
  hint?: string;
  /** A CSS colour to show as a small swatch. */
  swatch?: string;
}

/** Which vocabulary a field draws on. */
export type SuggestKind = 'color' | 'length' | 'fontSize' | 'lineHeight' | 'fontWeight' | 'fontStyle' | 'fontFamily';

export type SuggestionIndex = Record<SuggestKind, Suggestion[]>;

// CSS named colours, less the ones that are only spelling variants (grey/gray).
const NAMED_COLORS = [
  'aliceblue', 'antiquewhite', 'aqua', 'aquamarine', 'azure', 'beige', 'bisque', 'black', 'blanchedalmond',
  'blue', 'blueviolet', 'brown', 'burlywood', 'cadetblue', 'chartreuse', 'chocolate', 'coral',
  'cornflowerblue', 'cornsilk', 'crimson', 'cyan', 'darkblue', 'darkcyan', 'darkgoldenrod', 'darkgray',
  'darkgreen', 'darkkhaki', 'darkmagenta', 'darkolivegreen', 'darkorange', 'darkorchid', 'darkred',
  'darksalmon', 'darkseagreen', 'darkslateblue', 'darkslategray', 'darkturquoise', 'darkviolet',
  'deeppink', 'deepskyblue', 'dimgray', 'dodgerblue', 'firebrick', 'floralwhite', 'forestgreen',
  'fuchsia', 'gainsboro', 'ghostwhite', 'gold', 'goldenrod', 'gray', 'green', 'greenyellow', 'honeydew',
  'hotpink', 'indianred', 'indigo', 'ivory', 'khaki', 'lavender', 'lavenderblush', 'lawngreen',
  'lemonchiffon', 'lightblue', 'lightcoral', 'lightcyan', 'lightgoldenrodyellow', 'lightgray',
  'lightgreen', 'lightpink', 'lightsalmon', 'lightseagreen', 'lightskyblue', 'lightslategray',
  'lightsteelblue', 'lightyellow', 'lime', 'limegreen', 'linen', 'magenta', 'maroon', 'mediumaquamarine',
  'mediumblue', 'mediumorchid', 'mediumpurple', 'mediumseagreen', 'mediumslateblue', 'mediumspringgreen',
  'mediumturquoise', 'mediumvioletred', 'midnightblue', 'mintcream', 'mistyrose', 'moccasin',
  'navajowhite', 'navy', 'oldlace', 'olive', 'olivedrab', 'orange', 'orangered', 'orchid',
  'palegoldenrod', 'palegreen', 'paleturquoise', 'palevioletred', 'papayawhip', 'peachpuff', 'peru',
  'pink', 'plum', 'powderblue', 'purple', 'rebeccapurple', 'red', 'rosybrown', 'royalblue', 'saddlebrown',
  'salmon', 'sandybrown', 'seagreen', 'seashell', 'sienna', 'silver', 'skyblue', 'slateblue', 'slategray',
  'snow', 'springgreen', 'steelblue', 'tan', 'teal', 'thistle', 'tomato', 'turquoise', 'violet', 'wheat',
  'white', 'whitesmoke', 'yellow', 'yellowgreen',
];

const FONT_SIZE_KEYWORDS = ['xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'];

const kw = (words: string[], hint?: (w: string) => string | undefined): Suggestion[] =>
  words.map(w => ({ insert: w, ...(hint?.(w) ? { hint: hint(w) } : {}) }));

/** A composite or alias isn't something a single field can point at. */
const isScalar = (t: TokenEntry) =>
  t.dtcgType !== 'shadow' && t.dtcgType !== 'typography' && !/^var\(/.test(t.rawValue.trim());

/** Every field's vocabulary, built once per graph. */
export function buildSuggestionIndex(tokens: TokenEntry[]): SuggestionIndex {
  const refs = (keep: (t: TokenEntry) => boolean, swatch = false): Suggestion[] =>
    tokens.filter(t => isScalar(t) && keep(t)).map(t => ({
      insert: `var(${t.name})`,
      hint:   t.rawValue,
      ...(swatch ? { swatch: t.rawValue } : {}),
    }));

  const isColor  = (t: TokenEntry) => t.dtcgType === 'color' || (t.dtcgType === undefined && t.type === 'color');
  const isLength = (t: TokenEntry) => t.dtcgType === 'dimension' || t.dtcgType === 'number';
  const weights  = Object.entries(DTCG_FONT_WEIGHTS)
    .filter(([name]) => name !== 'normal' && name !== 'bold');
  const families = [...new Set(tokens.filter(t => t.dtcgType === 'fontFamily' && isScalar(t)).map(t => t.rawValue.trim()))];

  return {
    color: [
      ...kw(['transparent', 'currentColor']),
      ...NAMED_COLORS.map(c => ({ insert: c, swatch: c })),
      ...refs(isColor, true),
    ],
    length:     refs(isLength),
    fontSize:   [...kw(FONT_SIZE_KEYWORDS), ...refs(isLength)],
    lineHeight: [...kw(['normal']), ...refs(isLength)],
    fontWeight: [
      ...kw(['normal', 'bold'], w => (w === 'bold' ? '700' : '400')),
      // DTCG-only names: accepted, written as their number (CSS can't read them).
      ...weights.map(([name, n]) => ({ insert: name, hint: String(n) })),
      ...kw(['100', '200', '300', '400', '500', '600', '700', '800', '900']),
      ...refs(t => t.dtcgType === 'fontWeight'),
    ],
    fontStyle:  kw(FONT_STYLE_KEYWORDS),
    fontFamily: [
      ...families.map(f => ({ insert: f })),
      ...kw(GENERIC_FAMILIES),
      ...refs(t => t.dtcgType === 'fontFamily'),
    ],
  };
}

/** The vocabulary for an ordinary token's value, by its type. */
export function suggestKindForToken(t: Pick<TokenEntry, 'dtcgType' | 'type'>): SuggestKind | null {
  switch (t.dtcgType) {
    case 'color':      return 'color';
    case 'dimension':  return 'length';
    case 'fontWeight': return 'fontWeight';
    case 'fontFamily': return 'fontFamily';
    default:           return t.dtcgType === undefined && t.type === 'color' ? 'color' : null;
  }
}

/** The word under the caret that a suggestion would replace (after a space, comma, slash or paren). */
export function fragmentOf(text: string): string {
  const m = /[^\s,/()]*$/.exec(text);
  return m ? m[0] : '';
}

/**
 * Suggestions matching the word being typed, best first: the word's own
 * spelling, then a `--name` typed without its `var(`. Nothing until at least
 * one character is typed — the list only appears in answer to typing.
 */
export function matchSuggestions(all: Suggestion[], text: string, limit = 6): Suggestion[] {
  const fragment = fragmentOf(text).toLowerCase();
  if (!fragment) { return []; }
  const out: Suggestion[] = [];
  for (const s of all) {
    const insert = s.insert.toLowerCase();
    const viaName = fragment.startsWith('--') && insert.startsWith(`var(${fragment}`);
    if ((insert.startsWith(fragment) || viaName) && insert !== fragment) { out.push(s); }
    if (out.length === limit) { break; }
  }
  return out;
}

/** `text` with the word being typed replaced by `s`. */
export function applySuggestion(text: string, s: Suggestion): string {
  const before = text.slice(0, text.length - fragmentOf(text).length);
  // `var(--sh` + `var(--shadow-color)` must not become `var(var(--shadow-color)`.
  if (s.insert.startsWith('var(') && before.endsWith('var(')) { return before.slice(0, -4) + s.insert; }
  return before + s.insert;
}

/**
 * Files matching what has been typed, best first: those whose name starts with it, then those
 * that contain it anywhere in the path. A file is a path, so — unlike a value — the whole text
 * is the fragment; and with nothing typed the first few are offered.
 */
export function matchPaths(all: Suggestion[], text: string, limit = 6): Suggestion[] {
  const exact = all.some(s => s.insert.toLowerCase() === text.trim().toLowerCase());
  // A whole file is already in the field (the one offered): show the others to choose from.
  const typed = exact ? '' : text.trim().toLowerCase();
  const base  = (s: Suggestion) => s.insert.slice(s.insert.lastIndexOf('/') + 1).toLowerCase();
  const rest  = all.filter(s => s.insert.toLowerCase() !== text.trim().toLowerCase());
  if (!typed) { return rest.slice(0, limit); }
  const starts = rest.filter(s => s.insert.toLowerCase().startsWith(typed) || base(s).startsWith(typed));
  const inside = rest.filter(s => !starts.includes(s) && s.insert.toLowerCase().includes(typed));
  return [...starts, ...inside].slice(0, limit);
}
