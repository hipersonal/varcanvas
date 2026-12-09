// CSS math functions as composite tokens (VAR-219) — `calc()`, `min()`, `max()`, `clamp()`.
//
// A value that is wholly one of these functions is drawn per argument, like a shadow is drawn
// per parameter, so each argument can be a literal or a connector from a token of its own.
//
//   calc(var(--gap) * 2 + 4px)   operands  var(--gap), 2, 4px     operators  *, +
//   min(100%, var(--max-width))  arguments 100%, var(--max-width)
//   clamp(1rem, 2.5vw, 2rem)     arguments minimum, preferred, maximum
//
// Every argument is kept as the CSS text it was written as, so parse → format gives back what
// the author wrote (spacing apart).
//
// Pure, no imports: the host (gating) and the webview (display, editing, creation) share it.

export const CSS_FUNCTIONS = ['calc', 'min', 'max', 'clamp'] as const;
export type CssFunctionName = typeof CSS_FUNCTIONS[number];

export const CALC_OPERATORS = ['+', '-', '*', '/'] as const;
export type CalcOperator = typeof CALC_OPERATORS[number];

export interface CssFunction {
  fn:    CssFunctionName;
  /** The arguments (calc: the operands), as written. */
  args:  string[];
  /** calc only: the operator after each operand but the last, so `ops.length === args.length - 1`. */
  ops:   CalcOperator[];
}

/** Arguments a function takes. `clamp` is always three; the others have no upper bound but need two to mean anything. */
export const ARGUMENT_COUNT: Record<CssFunctionName, { min: number; max: number }> = {
  calc: { min: 2, max: 8 }, min: { min: 2, max: 8 }, max: { min: 2, max: 8 }, clamp: { min: 3, max: 3 },
};

/** What a freshly made function holds: sensible, valid literals, in the order of its arguments. */
export const DEFAULT_ARGUMENTS: Record<CssFunctionName, { args: string[]; ops: CalcOperator[] }> = {
  calc:  { args: ['100%', '16px'],               ops: ['-'] },
  min:   { args: ['100%', '960px'],              ops: [] },
  max:   { args: ['16px', '1vw'],                ops: [] },
  clamp: { args: ['1rem', '2.5vw', '2rem'],      ops: [] },
};

const isOperator = (s: string): s is CalcOperator => (CALC_OPERATORS as readonly string[]).includes(s);
const FUNCTION_RE = /^(calc|min|max|clamp)\(([\s\S]*)\)$/i;

/** True when the parentheses of `text` balance and never close more than they open. */
export function balanced(text: string): boolean {
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') { depth++; }
    if (ch === ')' && --depth < 0) { return false; }
  }
  return depth === 0;
}

/** The text between the outer parentheses, when the first `(` is closed by the last `)`. */
function inside(value: string): { fn: CssFunctionName; body: string } | null {
  const m = FUNCTION_RE.exec(value.trim());
  if (!m) { return null; }
  const body = m[2];
  // `min(a) + min(b)` matches the pattern but is not one function.
  return balanced(body) ? { fn: m[1].toLowerCase() as CssFunctionName, body } : null;
}

function splitCommas(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of body) {
    if (ch === '(') { depth++; }
    if (ch === ')') { depth--; }
    if (ch === ',' && depth === 0) { out.push(current.trim()); current = ''; } else { current += ch; }
  }
  out.push(current.trim());
  return out;
}

/** Split a calc() body into operands and the operators between them. `+` and `-` count only with space around them, as CSS requires. */
function splitCalc(body: string): { args: string[]; ops: CalcOperator[] } | null {
  const args: string[] = [];
  const ops: CalcOperator[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '(') { depth++; }
    if (ch === ')') { depth--; }
    const spaced = /\s/.test(body[i - 1] ?? '') && /\s/.test(body[i + 1] ?? '');
    if (depth === 0 && ((ch === '*' || ch === '/') || ((ch === '+' || ch === '-') && spaced)) && current.trim()) {
      args.push(current.trim()); ops.push(ch as CalcOperator); current = '';
    } else { current += ch; }
  }
  args.push(current.trim());
  return args.every(a => a !== '') ? { args, ops } : null;
}

/** The function a token's whole value is, or null for anything else (including a value that merely contains one). */
export function parseCssFunction(value: string | undefined): CssFunction | null {
  const open = value ? inside(value) : null;
  if (!open) { return null; }
  const { fn, body } = open;
  if (fn === 'calc') {
    const calc = splitCalc(body);
    return calc && calc.args.length >= 2 ? { fn, ...calc } : null;
  }
  const args = splitCommas(body);
  if (args.some(a => a === '')) { return null; }
  const { min, max } = ARGUMENT_COUNT[fn];
  return args.length >= min && args.length <= max ? { fn, args, ops: [] } : null;
}

/** The CSS text of a function. */
export function formatCssFunction({ fn, args, ops }: CssFunction): string {
  if (fn === 'calc') { return `calc(${args.map((a, i) => (i < ops.length ? `${a} ${ops[i]}` : a)).join(' ')})`; }
  return `${fn}(${args.join(', ')})`;
}

/** The function with one argument replaced. Null for a role it does not have, or an empty or unbalanced value. */
export function withArgument(f: CssFunction, index: number, value: string): CssFunction | null {
  const v = value.trim();
  if (index < 0 || index >= f.args.length || v === '' || !balanced(v)) { return null; }
  return { ...f, args: f.args.map((a, i) => (i === index ? v : a)) };
}

/** The function with one operator replaced. Null for an operator calc() does not have. */
export function withOperator(f: CssFunction, index: number, op: string): CssFunction | null {
  return f.fn === 'calc' && index >= 0 && index < f.ops.length && isOperator(op.trim())
    ? { ...f, ops: f.ops.map((o, i) => (i === index ? op.trim() as CalcOperator : o)) }
    : null;
}

/** Why `value` cannot be an argument of a function, or undefined when it can. A comma would split it into two. */
export function argumentProblem(value: string): string | undefined {
  const v = value.trim();
  if (v === '') { return 'An argument cannot be empty.'; }
  if (!balanced(v)) { return 'The parentheses do not match.'; }
  if (splitCommas(v).length > 1) { return 'An argument cannot contain a comma.'; }
  return undefined;
}

// ── Roles (the part ids a card and its connectors use) ───────────────────────

export const argRole = (i: number) => `arg${i}`;
export const opRole  = (i: number) => `op${i}`;
/** Which argument or operator a role names. */
export function roleIndex(role: string): { kind: 'arg' | 'op'; index: number } | null {
  const m = /^(arg|op)(\d+)$/.exec(role);
  return m ? { kind: m[1] as 'arg' | 'op', index: Number(m[2]) } : null;
}
