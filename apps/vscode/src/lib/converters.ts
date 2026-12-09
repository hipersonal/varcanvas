// Converters — tracked relationships between two sets of tokens (VAR-166).
//
// A Set Reversal converter says: this output set is the INPUT set read in the
// opposite step order. It is a live link, like a Blender converter node — the
// input can be a brand primitive set, a light ramp, or later another brand's
// set — and it is what the canvas draws between the two cards.
//
// A reversal is found by comparing sets (`setMapping`), so the files stay the
// source of truth: a converter record only remembers that a relationship
// exists, who its two ends are, and what the output looked like when it was
// last in sync. Detected and user-created converters are the same thing.
//
// A second kind joins the first (VAR-33): a colour-ramp *generator* reads one
// colour token — its seed — and writes a set from it. The seed is a token, not a
// set, and nothing is generated yet: this is the record of the link, the same
// way a reversal is recorded before it is applied.
//
// Pure: no vscode, no fs. Persisted in the sidecar (see `sidecar.ts`).

import {
  compareSets, setViewOf, MIN_STEPS,
  type CompareCtx, type SetComparison, type SetView,
} from './setMapping';

// ── Types ────────────────────────────────────────────────────────────────────

/** Minimal shape of a set card — satisfied by `CollectionEntry`. */
export interface CardLike {
  id:     string;
  prefix: string;
  label:  string;
  scope?: string;
  theme?: string;
  tokens: Array<{ name: string; rawValue: string; refs: string[]; layer?: string }>;
}

/**
 * Identity of a set, stable across rebuilds. Not a card id: those are
 * derived (`prefix@theme`) and can change when a scope is renamed or two scopes
 * collide, whereas a set is its prefix plus where it is declared.
 */
export interface SetRef {
  prefix: string;
  scope?: string;
  theme?: string;
  layer?: string;
}

export type ConverterKind = 'setReversal' | 'generator';
export type ConverterOrigin = 'detected' | 'user';

/** What a Set Reversal does. `steps` is a literal step-order reversal; `lightness` (perceptual) is reserved. */
export interface ReversalParams { mode: 'steps' }

/** The ramp a generator makes from its seed: the generator modal's own controls. */
export interface GeneratorParams {
  /** How many shades. */
  steps:     number;
  /** The step names, lightest first. Absent for a canned 5 / 10 / 20 scale. */
  stepNames?: number[];
  /** The step (25…950) the seed colour sits on. */
  seedStep:  number;
  /** Lightness spread, 0–1. */
  spacing:   number;
  curve:     'linear' | 'ease-in' | 'ease-out';
  /** OKLCH lightness (0–1) of the lightest / darkest step, once an end has been dragged. Absent: `spacing` decides. */
  lightEnd?: number;
  darkEnd?:  number;
  /** Absent while the ramp is opaque. */
  transparency?: GeneratorTransparency;
}

export interface GeneratorTransparency {
  mode:      'shades' | 'flat';
  direction: 'increase' | 'decrease' | 'flat';
  curve:     'linear' | 'ease-in' | 'ease-out';
  min:       number;
  max:       number;
}

export const GENERATOR_CURVES: readonly GeneratorParams['curve'][] = ['linear', 'ease-in', 'ease-out'];
const CANNED_STEPS: readonly number[] = [5, 10, 20];

/** The step the seed sits on until it is told otherwise, and the range a step name may take. */
export const DEFAULT_SEED_STEP = 500;
export const SEED_STEP_RANGE = { min: 25, max: 950 } as const;

/** What a new generator makes until it is told otherwise: the modal's own defaults. */
export const DEFAULT_GENERATOR_PARAMS: GeneratorParams = { steps: 10, seedStep: DEFAULT_SEED_STEP, spacing: 0.5, curve: 'linear' };

export interface SidecarConverter {
  id:      string;
  kind:    ConverterKind;
  /** What a Set Reversal reads. Absent while it waits for a set to be attached. A generator has none: it reads `seed`. */
  source?: SetRef;
  /** What it writes. Absent while the converter waits for a set to be attached. */
  target?: SetRef;
  /** A generator's input: the colour token its ramp is made from, by name (`--blue-seed`). */
  seed?:   string;
  /**
   * A generator made from a colour typed into the modal, with no token behind it:
   * the colour to open the modal with again. Kept beside the parameters so every
   * generated set can be regenerated as it was made.
   */
  seedColour?: string;
  /**
   * The colour the seed token had when the set was last generated from it (`#RRGGBB` or
   * `#RRGGBBAA`). A live generator regenerates when the seed resolves to anything else, and
   * leaves the set alone while it does not: a hand-edited shade with the seed unchanged is not
   * the seed moving. Absent on a record from before it was kept, until a baseline is taken.
   */
  seedSync?: string;
  params:  ReversalParams | GeneratorParams;
  origin:  ConverterOrigin;
  /** Input changes flow to the output. Off means track and report only. */
  live:    boolean;
  /** The link was broken by hand-editing the output. Reported, never overwritten. */
  paused?: boolean;
  /** Fingerprint of the output's members the last time it was in sync. */
  sync?:   string;
}

/**
 * `linked` is a generator with both ends present. Whether its set matches what the
 * seed would generate is not judged yet, so it claims neither `inSync` nor `drifted`.
 */
export type ConverterStatus = 'inSync' | 'drifted' | 'paused' | 'sourceMissing' | 'targetMissing' | 'incomplete' | 'linked';

export interface ConverterView {
  id:       string;
  kind:     ConverterKind;
  origin:   ConverterOrigin;
  live:     boolean;
  paused:   boolean;
  status:   ConverterStatus;
  /** Steps the output would have to change to be the reversal again. */
  drift:    number;
  /** Why it drifted: the input moved (`input`) or the output was edited (`output`). */
  cause?:   'input' | 'output';
  mode?:    'ref' | 'value';
  /** Which ends have no set attached yet, when it is `incomplete`. */
  open?:    'input' | 'output' | 'both';
  /** Card ids at push time — what edges and nodes attach to. */
  sourceId?: string;
  targetId?: string;
  /** A generator's seed token, by name: the node its input line leaves from. */
  seed?:     string;
  seedId?:   string;
  /** A generator's saved parameters and literal seed colour (see {@link SidecarConverter.seedColour}). */
  params?:     GeneratorParams;
  seedColour?: string;
  /** The seed's colour when the set was last generated from it (see {@link SidecarConverter.seedSync}). */
  seedSync?:   string;
  /** It writes what its own input reads (converterLoops.ts): drawn as an error, never applied on its own. */
  loop?:       boolean;
  /** Caption for the node, e.g. `color-brand-*`. */
  detail:   string;
}

// ── Identity ─────────────────────────────────────────────────────────────────

/** Where a card is declared: its scope, or its theme in JSON mode. */
const placeOf = (x: { scope?: string; theme?: string }) => x.scope ?? x.theme ?? '';

export function refOfCard(card: CardLike): SetRef {
  const layer = card.tokens.find(t => t.layer)?.layer;
  return {
    prefix: card.prefix,
    ...(card.scope ? { scope: card.scope } : {}),
    ...(card.theme ? { theme: card.theme } : {}),
    ...(layer ? { layer } : {}),
  };
}

export function matchesRef(ref: SetRef, card: CardLike): boolean {
  return ref.prefix === card.prefix && placeOf(ref) === placeOf(card);
}

export function findCard<C extends CardLike>(cards: readonly C[], ref: SetRef): C | undefined {
  return cards.find(c => matchesRef(ref, c));
}

/**
 * The id a detected converter gets: named for what it writes. A converter made
 * by hand gets an opaque one (`newConverterId`) because its ends can be
 * attached and changed, and an id must not change with them.
 */
export function converterId(target: SetRef): string {
  return `rev:${target.prefix}|${placeOf(target)}`;
}

/** The shape of an id made by hand. The webview makes it, so its undo can name the converter. */
export const USER_CONVERTER_ID = /^conv:[a-z0-9]{4,16}$/;

export function newConverterId(taken: Iterable<string> = []): string {
  const used = new Set(taken);
  for (;;) {
    const id = `conv:${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
    if (!used.has(id)) { return id; }
  }
}

/** A colour-ramp generator, as opposed to a Set Reversal. */
export function isGenerator(conv: Pick<SidecarConverter, 'kind'>): boolean {
  return conv.kind === 'generator';
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const clamp01  = (n: number) => Math.min(1, Math.max(0, n));

/** Generator params from whatever the sidecar holds, with anything unusable replaced by the default. */
export function normaliseGeneratorParams(raw: unknown): GeneratorParams {
  const o = isRecord(raw) ? raw : {};
  const d = DEFAULT_GENERATOR_PARAMS;
  const names = Array.isArray(o.stepNames)
    ? [...new Set(o.stepNames.filter((n): n is number => Number.isInteger(n) && n >= 0 && n <= 1000))].sort((x, y) => x - y)
    : [];
  const stepNames = names.length >= 2 ? names : undefined;
  const steps = stepNames ? stepNames.length
    : CANNED_STEPS.includes(o.steps as number) ? o.steps as number : d.steps;
  const seedStep = typeof o.seedStep === 'number' && Number.isInteger(o.seedStep)
    && o.seedStep >= SEED_STEP_RANGE.min && o.seedStep <= SEED_STEP_RANGE.max ? o.seedStep : d.seedStep;
  const t = isRecord(o.transparency) ? o.transparency : undefined;
  const transparency: GeneratorTransparency | undefined = t && (t.mode === 'shades' || t.mode === 'flat') ? {
    mode:      t.mode,
    direction: t.direction === 'increase' || t.direction === 'decrease' || t.direction === 'flat' ? t.direction : 'increase',
    curve:     GENERATOR_CURVES.find(c => c === t.curve) ?? 'linear',
    min:       typeof t.min === 'number' && Number.isFinite(t.min) ? clamp01(t.min) : 0.1,
    max:       typeof t.max === 'number' && Number.isFinite(t.max) ? clamp01(t.max) : 1,
  } : undefined;
  return {
    steps, ...(stepNames ? { stepNames } : {}), seedStep,
    spacing: typeof o.spacing === 'number' && Number.isFinite(o.spacing) ? clamp01(o.spacing) : d.spacing,
    curve:   GENERATOR_CURVES.find(c => c === o.curve) ?? d.curve,
    ...(typeof o.lightEnd === 'number' && Number.isFinite(o.lightEnd) ? { lightEnd: clamp01(o.lightEnd) } : {}),
    ...(typeof o.darkEnd === 'number' && Number.isFinite(o.darkEnd) ? { darkEnd: clamp01(o.darkEnd) } : {}),
    ...(transparency ? { transparency } : {}),
  };
}

/** A literal colour the modal can open with: a 6- or 8-digit hex. */
export const normaliseSeedColour = (raw: unknown): string | undefined =>
  (typeof raw === 'string' && /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw) ? raw.toUpperCase() : undefined);

/** Two references to the same set. */
export function sameRef(a: SetRef | undefined, b: SetRef | undefined): boolean {
  return !!a && !!b && a.prefix === b.prefix && placeOf(a) === placeOf(b);
}

/** Fingerprint of a set's members: names and values, order-independent. */
export function setHash(view: SetView): string {
  const text = view.members.map(m => `${m.name}\u0000${m.rawValue}`).sort().join('\u0001');
  let h = 5381;
  for (let i = 0; i < text.length; i++) { h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; }
  return h.toString(36);
}

// ── What the output should hold ──────────────────────────────────────────────

/**
 * The declarations a reversal of `input` writes into a set called `outputPrefix`.
 *
 * Aliased, so a change of value upstream flows through `var()` untouched:
 * `--color-primary-50: var(--color-brand-900)`. Two scopes of one set cannot
 * alias each other (a dark `--x-50: var(--x-900)` would resolve to the dark
 * `--x-900`, a cycle), so there the values are copied instead.
 *
 * So are they for a converter on a loop (see converterLoops.ts): `literalOf` is given then, and
 * turns each input value into the literal at the end of its chain, so that nothing written
 * refers back round the ring.
 */
export function expectedMembers(
  input: SetView, outputPrefix: string, literalOf?: (rawValue: string) => string,
): Array<{ step: string; name: string; value: string }> {
  const copy = input.prefix === outputPrefix;
  const m = input.members.length;
  return input.members.map((member, j) => {
    const from = input.members[m - 1 - j];
    const value = literalOf ? literalOf(from.rawValue) : copy ? from.rawValue : `var(${from.name})`;
    return { step: member.step, name: `${outputPrefix}-${member.step}`, value };
  });
}

// ── Judging a converter ──────────────────────────────────────────────────────

export interface Evaluation<C extends CardLike = CardLike> {
  status:      ConverterStatus;
  drift:       number;
  cause?:      'input' | 'output';
  comparison?: SetComparison;
  source?:     C;
  target?:     C;
}

export function evaluateConverter<C extends CardLike>(
  conv: SidecarConverter, cards: readonly C[], ctx: CompareCtx,
): Evaluation<C> {
  const source = conv.source ? findCard(cards, conv.source) : undefined;
  const target = conv.target ? findCard(cards, conv.target) : undefined;
  if (isGenerator(conv)) {
    if (!conv.target || (!conv.seed && !conv.seedColour)) { return { status: 'incomplete', drift: 0, ...(target ? { target } : {}) }; }
    if (!target) { return { status: 'targetMissing', drift: 0 }; }
    // Without a way to look a token up the seed cannot be judged missing.
    if (conv.seed && ctx.valueOf && ctx.valueOf(conv.seed) === undefined) { return { status: 'sourceMissing', drift: 0, target }; }
    return { status: 'linked', drift: 0, target };
  }
  // Waiting for a set to be attached: not broken, and nothing to compare.
  if (!conv.source || !conv.target) { return { status: 'incomplete', drift: 0, ...(source ? { source } : {}), ...(target ? { target } : {}) }; }
  if (!source) { return { status: 'sourceMissing', drift: 0, target }; }
  if (!target) { return { status: 'targetMissing', drift: 0, source }; }

  const targetView = setViewOf(target);
  const comparison = compareSets(setViewOf(source), targetView, ctx);
  const drift = comparison.drift + (comparison.total - comparison.covered);
  const ok = comparison.relation === 'reversed';
  // Never synced (a converter created by hand over an output that is not yet the
  // reversal) means nothing has been edited since: it is waiting to be applied,
  // not broken, so it must not be paused.
  const cause = ok ? undefined : (conv.sync === undefined || conv.sync === setHash(targetView) ? 'input' : 'output');
  const status: ConverterStatus = conv.paused ? 'paused' : ok ? 'inSync' : 'drifted';
  return { status, drift, ...(cause ? { cause } : {}), comparison, source, target };
}

/** Whether the input end has something attached: a Set Reversal's set, or a generator's seed. */
const inputOf = (conv: SidecarConverter): SetRef | string | undefined => (isGenerator(conv) ? conv.seed ?? conv.seedColour : conv.source);

export function viewConverters(
  converters: readonly SidecarConverter[], cards: readonly CardLike[], ctx: CompareCtx,
  looped: ReadonlySet<string> = new Set(),
): ConverterView[] {
  return converters.map(conv => {
    const ev = evaluateConverter(conv, cards, ctx);
    return {
      id: conv.id, kind: conv.kind, origin: conv.origin, live: conv.live, paused: !!conv.paused,
      status: ev.status, drift: ev.drift,
      ...(ev.cause ? { cause: ev.cause } : {}),
      ...(ev.comparison ? { mode: ev.comparison.mode } : {}),
      ...(ev.status === 'incomplete' ? { open: (inputOf(conv) ? 'output' : conv.target ? 'input' : 'both') as 'input' | 'output' | 'both' } : {}),
      ...(ev.source ? { sourceId: ev.source.id } : {}),
      ...(ev.target ? { targetId: ev.target.id } : {}),
      ...(isGenerator(conv) && conv.seed ? { seed: conv.seed, seedId: conv.seed, ...(conv.seedSync ? { seedSync: conv.seedSync } : {}) } : {}),
      ...(isGenerator(conv) ? { params: conv.params as GeneratorParams, ...(conv.seedColour ? { seedColour: conv.seedColour } : {}) } : {}),
      ...(looped.has(conv.id) ? { loop: true } : {}),
      detail: isGenerator(conv)
        ? (conv.seed ? conv.seed.replace(/^--/, '') : '')
        : (conv.source ? `${conv.source.prefix.replace(/^--/, '')}-*` : ''),
    };
  });
}

// ── Detection ────────────────────────────────────────────────────────────────

export interface DetectedReversal {
  source: SetRef;
  target: SetRef;
  comparison: SetComparison;
}

/**
 * Every complete reversal among these cards. Partial ones are never taken over
 * on their own — a sparse dark override file is a hand-made decision, not a
 * mirror — though a converter can still be created on one by hand.
 *
 * An output is paired with the set its members reference when that set is
 * reversed into it (the brand ramp feeding a dark semantic ramp); failing
 * that, a themed card is compared with the base card of its own set by value.
 */
export function detectReversals(cards: readonly CardLike[], ctx: CompareCtx): DetectedReversal[] {
  const bases = cards.filter(c => c.id === c.prefix);
  // A member name is owned by its base card; themed cards only ever fill gaps.
  const owner = new Map<string, CardLike>();
  for (const c of bases) { for (const t of c.tokens) { owner.set(t.name, c); } }
  for (const c of cards) { for (const t of c.tokens) { if (!owner.has(t.name)) { owner.set(t.name, c); } } }

  const found: DetectedReversal[] = [];
  for (const out of cards) {
    if (out.tokens.length < MIN_STEPS) { continue; }
    const outView = setViewOf(out);

    // 1. By reference: which other set do this one's members point into?
    const hits = new Map<CardLike, number>();
    for (const member of out.tokens) {
      let cur: string | undefined = member.refs[0];
      for (let hop = 0; cur !== undefined && hop < 4; hop++) {
        const o = owner.get(cur);
        if (o && o.prefix !== out.prefix) { hits.set(o, (hits.get(o) ?? 0) + 1); break; }
        cur = ctx.follow(cur);
      }
    }
    const candidates = [...hits.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    let matched = false;
    for (const input of candidates) {
      const comparison = compareSets(setViewOf(input), outView, ctx);
      if (comparison.relation === 'reversed' && comparison.mode === 'ref') {
        found.push({ source: refOfCard(input), target: refOfCard(out), comparison });
        matched = true;
        break;
      }
    }
    if (matched) { continue; }

    // 2. By value: a themed card against the base card of its own set.
    if (out.id !== out.prefix) {
      const base = bases.find(b => b.prefix === out.prefix);
      if (base) {
        const comparison = compareSets(setViewOf(base), outView, ctx);
        if (comparison.relation === 'reversed') {
          found.push({ source: refOfCard(base), target: refOfCard(out), comparison });
        }
      }
    }
  }
  return found;
}

// ── Keeping the sidecar's list up to date ────────────────────────────────────

export interface ConverterState {
  converters: SidecarConverter[];
  /** Detected converters the user removed — not to be detected again. */
  dismissed:  string[];
}

/**
 * Fold what the graph shows into what the sidecar remembers. Returns the same
 * state object when nothing changed, so a caller writes the sidecar only when
 * it has to (a graph is rebuilt on every file save).
 *
 *  - A reversal not yet known and not dismissed is recorded, as detected.
 *  - A live converter whose output was edited by hand is paused, never fixed:
 *    the edit was deliberate and breaks the link.
 *  - A record that lacks its sync fingerprint while in sync gets one.
 */
export function syncConverters(
  state: ConverterState, cards: readonly CardLike[], ctx: CompareCtx,
): { state: ConverterState; changed: boolean } {
  let converters = state.converters;
  let changed = false;
  const edit = (next: SidecarConverter[]) => { converters = next; changed = true; };

  const known = new Set(converters.map(c => c.id));
  const dismissed = new Set(state.dismissed);
  for (const d of detectReversals(cards, ctx)) {
    const id = converterId(d.target);
    if (known.has(id) || dismissed.has(id)) { continue; }
    // One output has one reversal: a converter already pointed at it (perhaps
    // re-pointed there by hand, under another id) is that reversal.
    if (converters.some(c => sameRef(c.target, d.target))) { continue; }
    const target = findCard(cards, d.target);
    edit([...converters, {
      id, kind: 'setReversal', source: d.source, target: d.target,
      params: { mode: 'steps' }, origin: 'detected', live: true,
      ...(target ? { sync: setHash(setViewOf(target)) } : {}),
    }]);
    known.add(id);
  }

  const next = converters.map(conv => {
    if (isGenerator(conv)) { return conv; }   // nothing to fingerprint or pause yet
    const ev = evaluateConverter(conv, cards, ctx);
    if (ev.status === 'inSync' && ev.target && conv.sync !== setHash(setViewOf(ev.target))) {
      return { ...conv, sync: setHash(setViewOf(ev.target)) };
    }
    if (ev.status === 'drifted' && ev.cause === 'output' && conv.live) {
      return { ...conv, paused: true };
    }
    return conv;
  });
  if (next.some((c, i) => c !== converters[i])) { edit(next); }

  return changed ? { state: { ...state, converters }, changed } : { state, changed };
}

/** Rename a set everywhere a converter refers to it. */
export function renameSetRefs(state: ConverterState, from: string, to: string): { state: ConverterState; changed: boolean } {
  if (from === to) { return { state, changed: false }; }
  const rename = (ref: SetRef | undefined): SetRef | undefined => (ref && ref.prefix === from ? { ...ref, prefix: to } : ref);
  let changed = false;
  const converters = state.converters.map(c => {
    const source = rename(c.source), target = rename(c.target);
    if (source === c.source && target === c.target) { return c; }
    changed = true;
    const { source: _s, target: _t, ...rest } = c;
    // A detected converter is named for its output, so it follows a rename; one made by hand keeps its id.
    const id = target && c.id.startsWith('rev:') ? converterId(target) : c.id;
    return { ...rest, id, ...(source ? { source } : {}), ...(target ? { target } : {}) };
  });
  const dismissed = state.dismissed.map(id => {
    const prefix = `rev:${from}|`;
    if (!id.startsWith(prefix)) { return id; }
    changed = true;
    return `rev:${to}|${id.slice(prefix.length)}`;
  });
  return changed ? { state: { converters, dismissed }, changed } : { state, changed };
}

// ── Context ──────────────────────────────────────────────────────────────────

/**
 * What a comparison needs to know about the graph: how to follow a `var()`
 * hop, and how to turn a value that is only an alias into the literal at the
 * end of its chain. `distance` is the colour engine, injected so this stays
 * pure.
 */
export function buildCompareCtx(
  tokens: ReadonlyArray<{ name: string; rawValue: string; refs: string[] }>,
  distance?: (a: string, b: string) => number | undefined,
): CompareCtx {
  const byName = new Map<string, { rawValue: string; refs: string[] }>();
  for (const t of tokens) { if (!byName.has(t.name)) { byName.set(t.name, t); } }
  const ALIAS = /^var\(\s*(--[\w-]+)\s*\)$/;
  return {
    follow: name => byName.get(name)?.refs[0],
    valueOf: name => byName.get(name)?.rawValue,
    ...(distance ? { colorDistance: distance } : {}),
    resolveValue: raw => {
      let cur = raw.trim();
      for (let hop = 0; hop < 8; hop++) {
        const m = ALIAS.exec(cur);
        if (!m) { return cur; }
        const next = byName.get(m[1]);
        if (!next) { return cur; }
        cur = next.rawValue.trim();
      }
      return cur;
    },
  };
}


// ── Attaching a set to an end ────────────────────────────────────────────────

export type AttachResult =
  | { state: ConverterState; changed: boolean; displaced?: { id: string; ref: SetRef } }
  | { refused: 'sameSet' | 'unknown' };

/**
 * Attach a set to one end of a converter, or clear the end (`ref` undefined).
 * Dragging a set onto a connector replaces whatever was attached there, as a
 * new link does in Blender.
 *
 *  - An output has one reversal, so if another converter already writes this
 *    set it gives it up: that converter keeps its input and is left without an
 *    output. It is returned as `displaced`, so an undo can give it back.
 *  - An input may feed several converters.
 *  - A set cannot be both ends of one converter.
 *  - Either end changing makes the converter hand-made and forgets its sync
 *    fingerprint and pause, so it waits to be applied instead of rewriting its
 *    output on its own: a drag must never write a file.
 */
export function attachConverterEnd(
  state: ConverterState, id: string, end: 'source' | 'target', ref: SetRef | undefined,
): AttachResult {
  const conv = state.converters.find(c => c.id === id);
  if (!conv) { return { refused: 'unknown' }; }
  // A generator reads a token, not a set: only its output end takes one.
  if (isGenerator(conv) && end === 'source') { return { refused: 'unknown' }; }
  const other = end === 'source' ? conv.target : conv.source;
  if (ref && sameRef(ref, other)) { return { refused: 'sameSet' }; }
  if (ref ? sameRef(ref, conv[end]) : !conv[end]) { return { state, changed: false }; }

  let displaced: { id: string; ref: SetRef } | undefined;
  const reset = (c: SidecarConverter): SidecarConverter => {
    const { sync: _sync, paused: _paused, ...rest } = c;
    return { ...rest, origin: 'user' };
  };
  const converters = state.converters.map(c => {
    if (c.id === id) {
      const { [end]: _old, ...rest } = reset(c);
      return { ...rest, ...(ref ? { [end]: ref } : {}) } as SidecarConverter;
    }
    if (end === 'target' && ref && sameRef(c.target, ref)) {
      displaced = { id: c.id, ref: c.target! };
      const { target: _t, ...rest } = reset(c);
      return rest as SidecarConverter;
    }
    return c;
  });
  return { state: { ...state, converters }, changed: true, ...(displaced ? { displaced } : {}) };
}

/**
 * A converter made by hand: empty, or with either end already chosen. Ends go
 * through `attachConverterEnd`, so an output another converter writes is taken
 * from it, and the two ends cannot be the same set.
 */
export function addConverter(
  state: ConverterState, id: string, ends: { source?: SetRef; target?: SetRef } = {},
): AttachResult {
  if (state.converters.some(c => c.id === id)) { return { state, changed: false }; }
  let next: ConverterState = {
    ...state,
    converters: [...state.converters, { id, kind: 'setReversal', params: { mode: 'steps' }, origin: 'user', live: true }],
  };
  let displaced: { id: string; ref: SetRef } | undefined;
  for (const end of ['source', 'target'] as const) {
    const ref = ends[end];
    if (!ref) { continue; }
    const r = attachConverterEnd(next, id, end, ref);
    if ('refused' in r) { return r; }
    next = r.state;
    displaced = r.displaced ?? displaced;
  }
  return { state: next, changed: true, ...(displaced ? { displaced } : {}) };
}

/** JSON with keys in sorted order, so two records compare equal whichever order their fields were written in. */
const canonical = (v: unknown): string => JSON.stringify(v, (_k, x) =>
  (isRecord(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

export type GeneratorResult =
  | { state: ConverterState; changed: boolean; created: boolean; displaced?: { id: string; ref: SetRef } }
  | { refused: 'seedInSet' | 'sameSet' | 'unknown' };

/**
 * Record how a set was generated (VAR-33): its seed and the modal's parameters.
 * A set has one generator, so a second call for the same set updates the first.
 * The seed is a token (a live link, drawn as a line into the set) or just a
 * colour typed into the modal; with neither the parameters alone are kept.
 *
 * Another converter that already writes the set is left alone unless `takeOver`
 * is set — joining a seed by hand takes the set, a plain regeneration over a
 * reversal's output must not. A set cannot be generated from one of its own
 * members, and a record never writes a file.
 */
export function upsertGenerator(
  state: ConverterState, newId: string,
  ends: { seed?: string; seedColour?: string; seedSync?: string; target: SetRef },
  params: GeneratorParams,
  { targetMembers = [], takeOver = false }: { targetMembers?: readonly string[]; takeOver?: boolean } = {},
): GeneratorResult {
  if (ends.seed && targetMembers.includes(ends.seed)) { return { refused: 'seedInSet' }; }
  const input = {
    ...(ends.seed ? { seed: ends.seed, ...(ends.seedSync ? { seedSync: ends.seedSync } : {}) } : {}),
    ...(!ends.seed && ends.seedColour ? { seedColour: ends.seedColour } : {}),
  };

  const own = state.converters.find(c => isGenerator(c) && sameRef(c.target, ends.target));
  if (own) {
    const { seed: _s, seedColour: _c, seedSync: _y, ...rest } = own;
    const next: SidecarConverter = { ...rest, ...input, params, origin: 'user' };
    const changed = canonical(next) !== canonical(own);
    return { state: changed ? { ...state, converters: state.converters.map(c => (c === own ? next : c)) } : state, changed, created: false };
  }

  if (!takeOver && state.converters.some(c => sameRef(c.target, ends.target))) {
    return { state, changed: false, created: false };
  }
  if (state.converters.some(c => c.id === newId)) { return { state, changed: false, created: false }; }
  const added: ConverterState = {
    ...state,
    converters: [...state.converters, { id: newId, kind: 'generator', ...input, params, origin: 'user', live: true }],
  };
  const r = attachConverterEnd(added, newId, 'target', ends.target);
  return 'refused' in r ? r : { ...r, created: true, changed: true };
}

/**
 * Note the colour a generator's seed has now, as the one its set was generated from, without
 * writing the set: the baseline a live generator recorded before `seedSync` was kept starts from.
 * Only a generator that reads a seed token has one.
 */
export function markGeneratorSeed(state: ConverterState, id: string, seedSync: string): { state: ConverterState; changed: boolean } {
  const conv = state.converters.find(c => c.id === id);
  if (!conv || !isGenerator(conv) || !conv.seed || conv.seedSync === seedSync) { return { state, changed: false }; }
  return { state: { ...state, converters: state.converters.map(c => (c === conv ? { ...c, seedSync } : c)) }, changed: true };
}

/** A seed token renamed: every generator that reads it follows. */
export function renameSeedRefs(state: ConverterState, from: string, to: string): { state: ConverterState; changed: boolean } {
  if (from === to || !state.converters.some(c => isGenerator(c) && c.seed === from)) { return { state, changed: false }; }
  return {
    state: { ...state, converters: state.converters.map(c => (isGenerator(c) && c.seed === from ? { ...c, seed: to } : c)) },
    changed: true,
  };
}
