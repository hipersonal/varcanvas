// The canvas's keyword search, as pure functions (VAR-200).
//
// Shared by the VS Code app and the Figma plugin so the two cannot drift. The
// text being typed does not filter: a comma, Enter or leaving the field
// commits it as a chip, and only chips filter. Chips combine with OR: a card
// stays when it matches any of them.

/** What a search sees of a token. */
export interface SearchableToken { name: string; rawValue: string }
/** What a search sees of a set: its label, and each member. */
export interface SearchableSet { label: string; tokens: readonly SearchableToken[] }

/**
 * A comma commits the text before it as chips; what follows stays live.
 * Chips are kept once each, in the order they were committed.
 */
export function commitChips(chips: readonly string[], text: string): { chips: string[]; text: string } {
  if (!text.includes(',')) { return { chips: [...chips], text }; }
  const parts = text.split(',');
  const remainder = parts.pop() ?? '';
  const added = parts.map(p => p.trim()).filter(Boolean);
  const out = [...chips];
  for (const chip of added) { if (!out.includes(chip)) { out.push(chip); } }
  return { chips: out, text: remainder.trimStart() };
}

export const removeChip = (chips: readonly string[], chip: string): string[] => chips.filter(c => c !== chip);

/** Backspace on an empty field takes the last chip back out. */
export const popChip = (chips: readonly string[]): string[] => chips.slice(0, -1);

/** What the chips match against, lower-cased once. */
export const searchTerms = (chips: readonly string[]): string[] => chips.map(c => c.toLowerCase());

const has = (text: string, term: string) => text.toLowerCase().includes(term);

/** A token matches when its name or its value contains a term. With no terms, everything matches. */
export function tokenMatches(token: SearchableToken, terms: readonly string[]): boolean {
  return terms.length === 0 || terms.some(q => has(token.name, q) || has(token.rawValue, q));
}

/** A set matches by its label, or by any of its members. With no terms, everything matches. */
export function setMatches(set: SearchableSet, terms: readonly string[]): boolean {
  return terms.length === 0 || terms.some(q => has(set.label, q) || set.tokens.some(t => has(t.name, q) || has(t.rawValue, q)));
}
