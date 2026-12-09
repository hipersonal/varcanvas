// Converters that feed themselves.
//
// A Set Reversal writes its output from its input, and a generator writes a set from its
// seed. When the set that is written is also where the input takes its values from (through
// another converter, or through a `var()`), each run changes what the next one reads. Such a
// converter is on a loop.
//
// A loop is allowed, and shown: the converter is still drawn (in the danger colour) and can
// still be applied by hand. But it is applied by copying values, since aliases all the way
// round a ring leave no value anywhere, and it is never applied on its own, since a set that
// rewrites its own input would be rewritten without end.
//
// Pure.

import { findCard, isGenerator, type CardLike, type SidecarConverter } from './converters';
import type { CompareCtx } from './setMapping';

interface TokenLike { name: string; refs: string[]; theme?: string }

/**
 * The ids of the converters that are on a loop.
 *
 * Sets are joined by what derives from what: a Set Reversal's input to its output, the sets a
 * generator's seed reads to the set it writes, and a set to every set whose members read it. A
 * converter is on a loop when its output leads back to its input. A name can be declared once
 * per theme, so a reference is followed in the theme of the set that makes it.
 */
export function loopedConverters(
  converters: readonly SidecarConverter[], cards: readonly CardLike[], tokens: readonly TokenLike[],
): Set<string> {
  const looped = new Set<string>();
  if (converters.length === 0) { return looped; }

  const byName = new Map<string, TokenLike[]>();
  const declare = (t: TokenLike, theme?: string) => {
    const entry = t.theme || !theme ? t : { ...t, theme };
    const all = byName.get(t.name);
    if (all) { all.push(entry); } else { byName.set(t.name, [entry]); }
  };
  for (const t of tokens) { declare(t); }
  cards.forEach(c => c.tokens.forEach(t => declare(t, c.theme)));
  const tokenIn = (name: string, theme?: string): TokenLike | undefined => {
    const all = byName.get(name);
    return all?.find(t => t.theme === theme) ?? all?.find(t => !t.theme) ?? all?.[0];
  };

  const members = cards.map(c => new Set(c.tokens.map(t => t.name)));
  const ownerOf = (name: string, theme?: string): number | undefined => {
    const inTheme = cards.findIndex((c, i) => c.theme === theme && members[i].has(name));
    if (inTheme >= 0) { return inTheme; }
    const any = members.findIndex(m => m.has(name));
    return any >= 0 ? any : undefined;
  };

  /** The sets reached by following references from `starts`, as they resolve in `theme`. */
  const setsRead = (starts: Iterable<string>, theme?: string): Set<number> => {
    const seen = new Set(starts);
    const queue = [...seen];
    const owners = new Set<number>();
    while (queue.length > 0) {
      for (const ref of tokenIn(queue.pop()!, theme)?.refs ?? []) {
        if (seen.has(ref)) { continue; }
        seen.add(ref);
        const owner = ownerOf(ref, theme);
        if (owner !== undefined) { owners.add(owner); }
        queue.push(ref);
      }
    }
    return owners;
  };

  // from → the sets derived from it.
  const derived = new Map<number, Set<number>>();
  const join = (from: number, to: number) => {
    const set = derived.get(from);
    if (set) { set.add(to); } else { derived.set(from, new Set([to])); }
  };
  cards.forEach((c, i) => { for (const from of setsRead(members[i], c.theme)) { if (from !== i) { join(from, i); } } });

  const reversals: Array<{ id: string; source: number; target: number }> = [];
  const generators: Array<{ id: string; reads: Set<number>; target: number }> = [];
  for (const conv of converters) {
    const target = conv.target ? cards.indexOf(findCard(cards, conv.target) as CardLike) : -1;
    if (target < 0) { continue; }
    if (isGenerator(conv)) {
      if (!conv.seed) { continue; }
      const theme = cards[target].theme;
      const reads = setsRead([conv.seed], theme);
      const own = ownerOf(conv.seed, theme);
      if (own !== undefined) { reads.add(own); }
      for (const from of reads) { if (from !== target) { join(from, target); } }
      generators.push({ id: conv.id, reads, target });
      continue;
    }
    const source = conv.source ? cards.indexOf(findCard(cards, conv.source) as CardLike) : -1;
    if (source < 0 || source === target) { continue; }
    join(source, target);
    reversals.push({ id: conv.id, source, target });
  }

  const leadsTo = (from: number, to: number): boolean => {
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length > 0) {
      for (const next of derived.get(queue.pop()!) ?? []) {
        if (next === to) { return true; }
        if (!seen.has(next)) { seen.add(next); queue.push(next); }
      }
    }
    return false;
  };

  for (const r of reversals) { if (leadsTo(r.target, r.source)) { looped.add(r.id); } }
  for (const g of generators) {
    if ([...g.reads].some(from => from === g.target || leadsTo(g.target, from))) { looped.add(g.id); }
  }
  return looped;
}

/**
 * What a converter on a loop writes for an input value: the literal at the end of its chain of
 * references. A value that never reaches a literal (the references already go round) is kept as
 * it is written, since there is nothing better to write.
 */
export function literalResolver(ctx: CompareCtx): (rawValue: string) => string {
  return rawValue => ctx.resolveValue?.(rawValue) ?? rawValue;
}
