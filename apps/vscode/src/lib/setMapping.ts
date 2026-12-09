// Set mapping — how one set of tokens relates to another.
//
// Two sets of the same shape (a colour ramp with steps 50…900) are often
// related by construction: the dark ramp takes light's steps in the opposite
// order. Nothing in the files says so, which is why a Set Reversal converter
// (VAR-166) has to find out by comparing them.
//
// "Reversal" is defined over the INPUT set's own sorted steps, the way a
// designer reads it: output step N holds what input step (last − N) holds.
// 50 ↔ 900, 100 ↔ 800 … for a ten-step ramp. Outputs are aligned to the input
// by step name, so a partial output (dark covering only some steps) can still
// be judged, and the mirror is always taken over the input's whole range.
//
// Two ways to hold a value, two ways to compare:
//   ref   — the output's members reference the input's (var(--brand-900)).
//           Compared by which input member each one points at.
//   value — literals, or a copy of another scope. Compared by colour.
//
// Pure: no vscode, no fs. The colour distance is injected because the colour
// engine is async; tests pass a stub.

export interface SetMember {
  name:     string;
  /** The step suffix, e.g. `500` for `--color-brand-500`. */
  step:     string;
  rawValue: string;
  refs:     string[];
}

export interface SetView {
  prefix:  string;
  scope?:  string;
  theme?:  string;
  /** Sorted by step, numerically. */
  members: SetMember[];
}

export type SetRelation = 'identical' | 'reversed' | 'partial' | 'custom';
export type MemberVerdict = 'same' | 'reversed' | 'other';

export interface MemberComparison {
  step:     string;
  verdict:  MemberVerdict;
  /** True when "same" and "reversed" coincide — the middle step of an odd ramp. */
  ambiguous: boolean;
  /** What a reversal would put here (an input member name, or a value). */
  expected: string;
  /** What the output actually holds there. */
  actual:   string | undefined;
}

export interface SetComparison {
  relation: SetRelation;
  mode:     'ref' | 'value';
  members:  MemberComparison[];
  /** Output members that could be compared. */
  covered:  number;
  /** Steps in the input. */
  total:    number;
  /** Members that are not the reversal — the number of steps a reversal would have to fix. */
  drift:    number;
}

export interface CompareCtx {
  /** The first `var()` a token references — to follow a chain one hop. */
  follow(name: string): string | undefined;
  /** Distance between two colours (0 = identical); undefined when either is not a colour. */
  colorDistance?(a: string, b: string): number | undefined;
  /** A literal value for a raw value that may be a `var()` chain; defaults to the raw value. */
  resolveValue?(raw: string): string | undefined;
  /** A token's own raw value, or undefined when there is no such token. */
  valueOf?(name: string): string | undefined;
}

/** Colours closer than this count as the same (OKLab ΔE). */
export const COLOR_MATCH = 0.01;
/** Fewest steps worth calling a ramp: two members always "reverse" each other. */
export const MIN_STEPS = 3;

// ── Building a view ──────────────────────────────────────────────────────────

/** A set view from a card's members, ordered the way a ramp reads. */
export function setViewOf(card: {
  prefix: string; scope?: string; theme?: string;
  tokens: Array<{ name: string; rawValue: string; refs: string[] }>;
}): SetView {
  const members = card.tokens.map(t => ({
    name: t.name,
    step: t.name.startsWith(card.prefix + '-') ? t.name.slice(card.prefix.length + 1) : t.name,
    rawValue: t.rawValue,
    refs: t.refs,
  }));
  members.sort((a, b) => a.step.localeCompare(b.step, undefined, { numeric: true }));
  return {
    prefix: card.prefix,
    ...(card.scope ? { scope: card.scope } : {}),
    ...(card.theme ? { theme: card.theme } : {}),
    members,
  };
}

// ── Comparing ────────────────────────────────────────────────────────────────

/** Walk a member's `var()` chain until it lands on a member of `input`. */
function leafInto(member: SetMember, inputNames: Set<string>, ctx: CompareCtx): string | undefined {
  let cur: string | undefined = member.refs[0];
  for (let hops = 0; cur !== undefined && hops < 8; hops++) {
    if (inputNames.has(cur)) { return cur; }
    cur = ctx.follow(cur);
  }
  return undefined;
}

const norm = (v: string) => v.trim().toLowerCase();

/**
 * How `output` relates to `input`. See the module header for what a reversal
 * is. A set is only called `reversed` when it is complete and unambiguous;
 * a convincing but incomplete one is `partial`, and anything with some
 * members following the pattern and some not is `custom`, with per-member
 * verdicts saying which.
 */
export function compareSets(input: SetView, output: SetView, ctx: CompareCtx): SetComparison {
  const m = input.members.length;
  const inputNames = new Set(input.members.map(x => x.name));
  const indexByStep = new Map(input.members.map((x, i) => [x.step, i]));

  // Which way do the output's members hold their values?
  const leaves = output.members.map(o => leafInto(o, inputNames, ctx));
  // A set cannot take its values by reference from itself — `--x-50: var(--x-900)`
  // inside the dark scope would resolve to the dark `--x-900`, a cycle — so two
  // scopes of one set are always compared by value.
  const refMode = output.members.length > 0 && leaves.every(l => l !== undefined) && input.prefix !== output.prefix;

  const resolve = (raw: string) => (ctx.resolveValue ? ctx.resolveValue(raw) : raw);
  const sameValue = (a: string | undefined, b: string | undefined): boolean => {
    if (a === undefined || b === undefined) { return false; }
    const d = ctx.colorDistance?.(a, b);
    return d !== undefined ? d <= COLOR_MATCH : norm(a) === norm(b);
  };

  const members: MemberComparison[] = output.members.map((o, k) => {
    const j = indexByStep.get(o.step);
    if (j === undefined) {
      return { step: o.step, verdict: 'other' as const, ambiguous: false, expected: '', actual: refMode ? leaves[k] : resolve(o.rawValue) };
    }
    const mirror = input.members[m - 1 - j];
    const ident  = input.members[j];
    if (refMode) {
      const actual = leaves[k];
      const isRev  = actual === mirror.name;
      const isSame = actual === ident.name;
      return {
        step: o.step, ambiguous: isRev && isSame, expected: mirror.name, actual,
        verdict: isRev ? 'reversed' as const : isSame ? 'same' as const : 'other' as const,
      };
    }
    const actual = resolve(o.rawValue);
    const want   = resolve(mirror.rawValue);
    const have   = resolve(ident.rawValue);
    const isRev  = sameValue(actual, want);
    const isSame = sameValue(actual, have);
    return {
      step: o.step, ambiguous: isRev && isSame, expected: want ?? mirror.rawValue, actual,
      verdict: isRev ? 'reversed' as const : isSame ? 'same' as const : 'other' as const,
    };
  });

  const covered   = members.length;
  const decisive  = members.filter(x => !x.ambiguous);
  const allRev    = covered > 0 && members.every(x => x.verdict === 'reversed');
  const allSame   = covered > 0 && members.every(x => x.verdict === 'same' || x.ambiguous);
  const drift     = members.filter(x => x.verdict !== 'reversed').length;

  // A value comparison needs a ramp that is actually distinguishable from its
  // own reversal: with fewer than three steps, or one repeated colour, the
  // identity and the reversal are the same thing and nothing can be said.
  const distinguishable = refMode || (
    m >= MIN_STEPS &&
    new Set(input.members.map(x => norm(resolve(x.rawValue) ?? x.rawValue))).size >= 2
  );

  let relation: SetRelation = 'custom';
  if (distinguishable && decisive.length >= 2) {
    if (allRev)       { relation = covered === m ? 'reversed' : 'partial'; }
    else if (allSame) { relation = covered === m ? 'identical' : 'custom'; }
  }
  if (m < MIN_STEPS) { relation = 'custom'; }

  return { relation, mode: refMode ? 'ref' : 'value', members, covered, total: m, drift };
}
