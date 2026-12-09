// Taking one member out of a set, from the panel's member list: deleting it, or
// unlinking it so it stands on its own.
//
// Delete removes the variable. Anything that read it keeps the value it had, written
// in as a literal where `var(--member)` was, so deleting a step never leaves a
// dangling reference behind.
//
// Unlink cuts the member's declaration and pastes it right under the set, after one
// blank line, so the file reads as the set and then a token apart from it. Sets are
// found by name, so the host also remembers the token as unlinked (see sidecar).
//
// Pure: text in, text out.

import { placeDecls, scanDecls, setDeclValues, takeDecls, type ScannedDecl } from './writeback';

// ── References ──────────────────────────────────────────────────────────────

/** Every `var(…)` call in a value: where it starts and ends, the name it reads and its fallback. */
interface VarCall { start: number; end: number; name: string; fallback?: string }

function varCalls(value: string): VarCall[] {
  const out: VarCall[] = [];
  const re = /var\(\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value)) !== null) {
    let depth = 1;
    let i = m.index + m[0].length;
    let comma = -1;
    for (; i < value.length && depth > 0; i++) {
      const c = value[i];
      if (c === '(') { depth++; } else if (c === ')') { depth--; } else if (c === ',' && depth === 1 && comma === -1) { comma = i; }
    }
    if (depth !== 0) { break; } // unbalanced: leave the rest alone
    const close = i - 1;
    const body = value.slice(m.index + m[0].length, close);
    const name = (comma === -1 ? body : value.slice(m.index + m[0].length, comma)).trim();
    out.push({ start: m.index, end: i, name, ...(comma === -1 ? {} : { fallback: value.slice(comma + 1, close).trim() }) });
    re.lastIndex = m.index + m[0].length; // nested calls in a fallback are found on their own
  }
  return out;
}

/** The calls not inside another one's fallback. */
const outermost = (calls: VarCall[]): VarCall[] =>
  calls.filter(c => !calls.some(o => o !== c && o.start < c.start && c.end <= o.end));

/** Whether a value reads the named token. */
export function readsToken(value: string, name: string): boolean {
  return varCalls(value).some(c => c.name === name);
}

/** The value with every `var(--name)` (with or without a fallback) replaced by `literal`. */
export function inlineRef(value: string, name: string, literal: string): string {
  let out = value;
  // Outermost calls only, last first, so earlier offsets stay right.
  for (const c of outermost(varCalls(value)).reverse()) {
    if (c.name === name) { out = out.slice(0, c.start) + literal + out.slice(c.end); }
    else if (c.fallback !== undefined && readsToken(c.fallback, name)) {
      // `var(--other, var(--name))`: only the fallback reads it.
      const head = out.slice(c.start, c.end);
      const at = head.lastIndexOf(c.fallback);
      out = out.slice(0, c.start) + head.slice(0, at) + inlineRef(c.fallback, name, literal) + head.slice(at + c.fallback.length) + out.slice(c.end);
    }
  }
  return out;
}

/**
 * What a token holds as a literal in a scope: its value there, with every reference
 * followed to the value it ends in. `valueOf(name, scope)` is a token's declared value
 * in that scope, or in the base where it has none there; undefined when it is not
 * declared at all. A reference that cannot be followed (unknown, or a loop) keeps its
 * fallback when it has one, and is otherwise left as written.
 */
export function literalValue(
  name: string, scope: string, valueOf: (name: string, scope: string) => string | undefined,
  seen: ReadonlySet<string> = new Set(),
): string | undefined {
  const raw = valueOf(name, scope);
  if (raw === undefined || seen.has(name)) { return undefined; }
  return literalOfText(raw, scope, valueOf, new Set([...seen, name]));
}

function literalOfText(
  text: string, scope: string, valueOf: (name: string, scope: string) => string | undefined, seen: ReadonlySet<string>,
): string {
  let out = text;
  for (const c of outermost(varCalls(text)).reverse()) {
    const resolved = literalValue(c.name, scope, valueOf, seen)
      ?? (c.fallback !== undefined ? literalOfText(c.fallback, scope, valueOf, seen) : undefined);
    if (resolved !== undefined) { out = out.slice(0, c.start) + resolved + out.slice(c.end); }
  }
  return out;
}

/**
 * Write the deleted token's value into every declaration in `text` that reads it.
 * `literalIn(scope)` is the deleted token's value as a literal in that scope. The
 * deleted token's own declarations are left for the caller to remove.
 */
export function inlineDeletedRefs(text: string, name: string, literalIn: (scope: string) => string | undefined): string {
  const byScope = new Map<string, Map<string, string>>();
  for (const d of scanDecls(text)) {
    if (d.name === name || !readsToken(d.value, name)) { continue; }
    const literal = literalIn(d.scope);
    if (literal === undefined) { continue; }
    const values = byScope.get(d.scope) ?? new Map<string, string>();
    values.set(d.name, inlineRef(d.value, name, literal));
    byScope.set(d.scope, values);
  }
  let out = text;
  for (const [scope, values] of byScope) { out = setDeclValues(out, values, scope); }
  return out;
}

// ── Unlink ──────────────────────────────────────────────────────────────────

/**
 * Cut `member`'s declaration in `scope` and paste it under the set's last other
 * member in that scope, with one blank line between them. `others` are the set's
 * other members. Null when there is nothing to do: the member or the set is not
 * declared in that scope of this file.
 */
export function unlinkInText(text: string, member: string, others: readonly string[], scope: string): string | null {
  const otherSet = new Set(others);
  const inScope = scanDecls(text).filter(d => d.scope === scope);
  const own = inScope.find(d => d.name === member);
  const last = lastOf(inScope.filter(d => otherSet.has(d.name)));
  if (!own || !last) { return null; }
  const { text: cut, taken } = takeDecls(text, [{ name: member, scope }]);
  return placeDecls(cut, taken.map(t => ({ ...t, lines: ['', ...t.lines] })), { scope, after: last.name });
}

/**
 * Paste a member cut from another file under the set's last member in `scope`,
 * after one blank line. `lines` are the declaration's own lines.
 */
export function pasteUnderSet(text: string, member: { name: string; lines: string[]; indent: string }, others: readonly string[], scope: string): string | null {
  const otherSet = new Set(others);
  const last = lastOf(scanDecls(text).filter(d => d.scope === scope && otherSet.has(d.name)));
  if (!last) { return null; }
  return placeDecls(text, [{ name: member.name, scope, indent: member.indent, lines: ['', ...member.lines] }], { scope, after: last.name });
}

const lastOf = (decls: ScannedDecl[]): ScannedDecl | undefined =>
  decls.reduce<ScannedDecl | undefined>((a, b) => (!a || b.startLine > a.startLine ? b : a), undefined);

// ── Membership ──────────────────────────────────────────────────────────────

/** The sets without the members that were unlinked from them; a set left with none goes. */
export function withoutUnlinked<C extends { tokens: Array<{ name: string }> }>(collections: C[], unlinked: ReadonlySet<string>): C[] {
  if (unlinked.size === 0) { return collections; }
  return collections.flatMap(c => {
    if (!c.tokens.some(t => unlinked.has(t.name))) { return [c]; }
    const tokens = c.tokens.filter(t => !unlinked.has(t.name));
    return tokens.length > 0 ? [{ ...c, tokens }] : [];
  });
}
