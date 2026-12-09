// Live generators (VAR-33): a colour set generated from a seed token follows that token.
//
// When the seed resolves to another colour than the one the set was last generated from, the
// set is generated again from the new colour with the settings it was made with. A changed
// shade with the seed unchanged is not the seed moving, so it is left as it is. A record from
// before the seed's colour was kept takes the colour it has now as its starting point, and
// nothing is written for it.
//
// The seed is read where the set is declared. In a themed source a name can be declared once
// per theme, and a light set follows the light seed: read from another theme's declaration it
// would be generated from the wrong colour. A seed whose value reads a member of the set it
// generates is not followed at all, since each run would change the seed and start the next.
//
// Pure: what to do, not doing it. App posts the messages.

import type { CollectionEntry, TokenEntry } from '../types';
import type { ConverterView } from '../../../src/lib/converters';
import { hexOfRgba, rgbaOf, type RampStep } from './color';
import { buildRamp, withSetSteps, type RampParams } from './rampParams';
import { resolveColor } from './tokenColor';

export type LiveGeneratorWork =
  | { kind: 'regenerate'; id: string; seed: string; seedHex: string; card: CollectionEntry; params: RampParams; ramp: RampStep[] }
  | { kind: 'baseline'; id: string; seedHex: string };

/** A colour as the hex the record keeps: `#RRGGBB`, or `#RRGGBBAA` when it is not opaque. */
export function seedHexOf(colour: string | undefined): string | undefined {
  const rgba = colour ? rgbaOf(colour) : undefined;
  return rgba ? hexOfRgba(rgba) : undefined;
}

/** The set's numeric members, lightest step first, as the ramp is laid onto them. */
function stepsOf(card: CollectionEntry): Array<{ step: number }> {
  return card.tokens
    .map(t => ({ step: Number(t.name.slice(card.prefix.length + 1)) }))
    .filter(t => Number.isInteger(t.step))
    .sort((a, b) => a.step - b.step);
}

interface Declared { tokens: readonly TokenEntry[]; collections: readonly CollectionEntry[] }

const refsOf = (value: string): string[] => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]);

/**
 * Every token by name, as it stands in `theme`: the declaration of that theme first, then the
 * one that belongs to no theme, then any other. An unthemed row that carries an override for
 * the theme (CSS) takes the override's value.
 */
export function lookupInTheme(graph: Declared, theme: string | undefined): Map<string, TokenEntry> {
  const rank = (t: { theme?: string }) => (t.theme === theme ? 0 : t.theme ? 2 : 1);
  const all = [...graph.tokens, ...graph.collections.flatMap(c => c.tokens.map(t => (t.theme || !c.theme ? t : { ...t, theme: c.theme })))];
  const map = new Map<string, TokenEntry>();
  for (const wanted of [0, 1, 2]) {
    for (const t of all) {
      if (rank(t) !== wanted || map.has(t.name)) { continue; }
      const over = theme && !t.theme ? t.otherDecls?.find(d => d.theme === theme && !d.media?.length) : undefined;
      map.set(t.name, over ? { ...t, rawValue: over.rawValue, refs: refsOf(over.rawValue) } : t);
    }
  }
  return map;
}

/** Whether `seed`'s value reads one of `members`, directly or down a chain of references. */
function readsAny(seed: string, members: ReadonlySet<string>, lookup: Map<string, TokenEntry>): boolean {
  const seen = new Set<string>();
  const queue = [seed];
  while (queue.length > 0) {
    const name = queue.pop()!;
    if (seen.has(name)) { continue; }
    seen.add(name);
    for (const ref of lookup.get(name)?.refs ?? []) {
      if (members.has(ref)) { return true; }
      queue.push(ref);
    }
  }
  return false;
}

/** Whether the seed takes its colour from the set it would generate, where that set is declared. */
export function seedReadsSet(seed: string, card: CollectionEntry, graph: Declared): boolean {
  return readsAny(seed, new Set(card.tokens.map(t => t.name)), lookupInTheme(graph, card.theme));
}

/**
 * The colour a set's seed has where the set is declared. Undefined when the seed is not a
 * colour there, or when it reads the set itself.
 */
export function seedColourFor(seed: string, card: CollectionEntry, graph: Declared): string | undefined {
  return seedReadsSet(seed, card, graph) ? undefined : resolveColor(seed, lookupInTheme(graph, card.theme));
}

export function liveGeneratorWork(
  converters: readonly ConverterView[] | undefined,
  graph: Declared,
): LiveGeneratorWork[] {
  const out: LiveGeneratorWork[] = [];
  for (const conv of converters ?? []) {
    if (conv.kind !== 'generator' || !conv.live || conv.paused || !conv.seed || !conv.params || !conv.targetId) { continue; }
    if (conv.status === 'sourceMissing' || conv.status === 'targetMissing') { continue; }
    // The host found it on a loop, by a route the seed check below cannot see (another converter between).
    if (conv.loop) { continue; }
    const card = graph.collections.find(c => c.id === conv.targetId);
    if (!card) { continue; }
    const seedHex = seedHexOf(seedColourFor(conv.seed, card, graph));
    if (!seedHex) { continue; }
    if (!conv.seedSync) { out.push({ kind: 'baseline', id: conv.id, seedHex }); continue; }
    if (seedHexOf(conv.seedSync) === seedHex) { continue; }
    const steps = stepsOf(card);
    if (steps.length === 0) { continue; }
    const params = withSetSteps(conv.params, steps);
    const ramp = buildRamp(seedHex, params);
    if (ramp.length > 0) { out.push({ kind: 'regenerate', id: conv.id, seed: conv.seed, seedHex, card, params, ramp }); }
  }
  return out;
}
