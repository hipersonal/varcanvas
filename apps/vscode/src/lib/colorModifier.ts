// Colour modifiers as composite tokens — a colour in, the same colour changed, out.
//
// Written as CSS relative colour syntax, so the browser does the work live: when the colour
// it is made from changes, so does the result.
//
//   rgb(from var(--brand) r g b / 50%)        the brand colour at half opacity
//   rgb(from var(--brand) calc(r + 40) g b)   the brand colour with more red
//
// The source colour and each channel (red, green, blue, alpha) are a parameter of their own,
// a literal or a connector from a token. `r`, `g`, `b` and `alpha` keep the source's channel.
//
// Pure, no imports: the host (gating) and the webview (display, editing, creation) share it.

export const MODIFIER_CHANNELS = ['r', 'g', 'b'] as const;
export type ModifierChannel = typeof MODIFIER_CHANNELS[number];

/** Every parameter, in the order the card lists them. */
export const MODIFIER_ROLES = ['from', 'r', 'g', 'b', 'alpha'] as const;
export type ModifierRole = typeof MODIFIER_ROLES[number];

export interface ColorModifier {
  /** The colour it is made from: `var(--brand)`, `#3b82f6`… */
  from:   string;
  r:      string;
  g:      string;
  b:      string;
  /** Left out, the source's own alpha is kept and no `/ …` is written. */
  alpha?: string;
}

/** The channel keywords that keep the source's value. */
export const KEEP: Record<Exclude<ModifierRole, 'from'>, string> = { r: 'r', g: 'g', b: 'b', alpha: 'alpha' };

const OPEN_RE = /^rgba?\(\s*from\s+([\s\S]*)\)$/i;

function balanced(text: string): boolean {
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') { depth++; }
    if (ch === ')' && --depth < 0) { return false; }
  }
  return depth === 0;
}

/** Split on whitespace and on `/`, outside parentheses; a `/` is kept as a token of its own. */
function tokens(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = '';
  const flush = () => { if (current.trim()) { out.push(current.trim()); } current = ''; };
  for (const ch of body) {
    if (ch === '(') { depth++; }
    if (ch === ')') { depth--; }
    if (depth === 0 && ch === '/') { flush(); out.push('/'); continue; }
    if (depth === 0 && /\s/.test(ch)) { flush(); continue; }
    current += ch;
  }
  flush();
  return out;
}

/** The modifier a token's whole value is, or null for anything else. */
export function parseColorModifier(value: string | undefined): ColorModifier | null {
  const m = value ? OPEN_RE.exec(value.trim()) : null;
  if (!m || !balanced(m[1])) { return null; }
  const parts = tokens(m[1]);
  const slash = parts.indexOf('/');
  const head = slash < 0 ? parts : parts.slice(0, slash);
  const tail = slash < 0 ? [] : parts.slice(slash + 1);
  if (head.length !== 4 || (slash >= 0 && tail.length !== 1)) { return null; }
  const [from, r, g, b] = head;
  return { from, r, g, b, ...(tail.length ? { alpha: tail[0] } : {}) };
}

/** The CSS text of a modifier. An alpha that keeps the source's is left out. */
export function formatColorModifier({ from, r, g, b, alpha }: ColorModifier): string {
  const a = alpha && alpha !== KEEP.alpha ? ` / ${alpha}` : '';
  return `rgb(from ${from} ${r} ${g} ${b}${a})`;
}

export const isModifierRole = (role: string): role is ModifierRole => (MODIFIER_ROLES as readonly string[]).includes(role);

/** What a parameter is, as written; an alpha left out reads as the keyword that keeps it. */
export function modifierPart(m: ColorModifier, role: ModifierRole): string {
  return role === 'alpha' ? m.alpha ?? KEEP.alpha : m[role];
}

/** Why a typed parameter can't be written, or undefined when it can. */
export function modifierPartProblem(role: ModifierRole, value: string): string | undefined {
  const v = value.trim();
  if (v === '') { return role === 'from' ? 'A colour modifier needs a colour to start from.' : 'Enter a value, or the channel name to keep it.'; }
  if (!balanced(v)) { return 'The parentheses do not match.'; }
  if (tokens(v).length !== 1) { return 'One value only. Use calc() to combine several.'; }
  return undefined;
}

/** The modifier with one parameter replaced, or null when the value can't be written there. */
export function withModifierPart(m: ColorModifier, role: string, value: string): ColorModifier | null {
  if (!isModifierRole(role) || modifierPartProblem(role, value)) { return null; }
  return { ...m, [role]: value.trim() };
}

// ── Writing a change ─────────────────────────────────────────────────────────

/** `r` moved by `offset`: `calc(r + 40)`, `calc(r - 40)`, or `r` for no change. */
export function channelShift(channel: ModifierChannel, offset: number): string {
  if (!offset) { return channel; }
  return `calc(${channel} ${offset > 0 ? '+' : '-'} ${Math.abs(offset)})`;
}

/** An opacity, 0 to 100, as the alpha to write: `50%`, or the keyword that keeps the source's at 100. */
export function alphaPercent(percent: number): string {
  return percent >= 100 ? KEEP.alpha : `${Math.max(0, Math.round(percent))}%`;
}

// ── Working out the result ───────────────────────────────────────────────────
//
// The canvas draws the result as a swatch, and a token reading this one takes it as its
// colour, so the arithmetic is done here too: + - * /, parentheses, numbers and percentages,
// the channel keywords, and calc() around any of it — what a modifier is written with.

export interface Rgba { r: number; g: number; b: number; alpha: number }

type Lookup = (name: string) => number | undefined;

/** Evaluate one channel expression. `full` is what 100% is (255 for a channel, 1 for alpha). */
export function evalChannel(expr: string, source: Rgba, full: number, resolve: (ref: string) => string | undefined = () => undefined): number | undefined {
  const vars: Lookup = name => (name === 'r' || name === 'g' || name === 'b' || name === 'alpha' ? source[name] : name === 'none' ? 0 : undefined);
  const src = expr.trim();
  let i = 0;
  const ws = () => { while (/\s/.test(src[i] ?? '')) { i++; } };

  function primary(): number | undefined {
    ws();
    if (src[i] === '(') { i++; const v = sum(); ws(); if (src[i] !== ')') { return undefined; } i++; return v; }
    const fn = /^(calc|var)\(/i.exec(src.slice(i));
    if (fn) {
      i += fn[0].length;
      if (fn[1].toLowerCase() === 'var') {
        const name = /^\s*(--[\w-]+)\s*\)/.exec(src.slice(i));
        if (!name) { return undefined; }
        i += name[0].length;
        const text = resolve(name[1]);
        return text === undefined ? undefined : evalChannel(text, source, full, resolve);
      }
      const v = sum(); ws(); if (src[i] !== ')') { return undefined; } i++; return v;
    }
    const num = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(%)?/i.exec(src.slice(i));
    if (num) { i += num[0].length; const n = parseFloat(num[0]); return num[3] ? (n / 100) * full : n; }
    const word = /^[a-z]+/i.exec(src.slice(i));
    if (word) { i += word[0].length; return vars(word[0].toLowerCase()); }
    return undefined;
  }
  function product(): number | undefined {
    let v = primary();
    for (;;) {
      ws();
      const op = src[i];
      if (op !== '*' && op !== '/') { return v; }
      i++;
      const rhs = primary();
      if (v === undefined || rhs === undefined || (op === '/' && rhs === 0)) { return undefined; }
      v = op === '*' ? v * rhs : v / rhs;
    }
  }
  function sum(): number | undefined {
    let v = product();
    for (;;) {
      ws();
      const op = src[i];
      if (op !== '+' && op !== '-') { return v; }
      i++;
      const rhs = product();
      if (v === undefined || rhs === undefined) { return undefined; }
      v = op === '+' ? v + rhs : v - rhs;
    }
  }

  const value = sum();
  ws();
  return i === src.length ? value : undefined;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** The colour a modifier gives from `source`, or undefined when a channel can't be worked out. */
export function applyColorModifier(m: ColorModifier, source: Rgba, resolve?: (ref: string) => string | undefined): Rgba | undefined {
  const r = evalChannel(m.r, source, 255, resolve);
  const g = evalChannel(m.g, source, 255, resolve);
  const b = evalChannel(m.b, source, 255, resolve);
  const alpha = evalChannel(m.alpha ?? KEEP.alpha, source, 1, resolve);
  if (r === undefined || g === undefined || b === undefined || alpha === undefined) { return undefined; }
  return { r: clamp(r, 0, 255), g: clamp(g, 0, 255), b: clamp(b, 0, 255), alpha: clamp(alpha, 0, 1) };
}
