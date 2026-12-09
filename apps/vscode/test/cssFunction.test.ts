import { describe, it, expect } from 'vitest';
import {
  ARGUMENT_COUNT, DEFAULT_ARGUMENTS, CSS_FUNCTIONS, argumentProblem, formatCssFunction, parseCssFunction,
  roleIndex, withArgument, withOperator,
} from '../src/lib/cssFunction';

describe('parseCssFunction', () => {
  it('reads clamp as its three arguments', () => {
    expect(parseCssFunction('clamp(1rem, 2.5vw, 2rem)')).toEqual({ fn: 'clamp', args: ['1rem', '2.5vw', '2rem'], ops: [] });
  });

  it('reads min and max with any number of arguments', () => {
    expect(parseCssFunction('min(100%, var(--max-width))')?.args).toEqual(['100%', 'var(--max-width)']);
    expect(parseCssFunction('max(1px, 2px, 3px)')?.args).toHaveLength(3);
  });

  it('reads calc as operands and the operators between them', () => {
    expect(parseCssFunction('calc(var(--gap) * 2 + 4px)')).toEqual({ fn: 'calc', args: ['var(--gap)', '2', '4px'], ops: ['*', '+'] });
    expect(parseCssFunction('calc(100%/3)')).toMatchObject({ args: ['100%', '3'], ops: ['/'] });
  });

  it('keeps a negative number, a hyphenated name and a nested function whole', () => {
    expect(parseCssFunction('calc(-8px + var(--a-b))')).toMatchObject({ args: ['-8px', 'var(--a-b)'], ops: ['+'] });
    expect(parseCssFunction('clamp(1rem, calc(1vw + 4px), 2rem)')?.args[1]).toBe('calc(1vw + 4px)');
    expect(parseCssFunction('calc((1px + 2px) * 3)')).toMatchObject({ args: ['(1px + 2px)', '3'], ops: ['*'] });
  });

  it('is case-insensitive about the function name', () => {
    expect(parseCssFunction('CLAMP(1px, 2px, 3px)')?.fn).toBe('clamp');
  });

  it('is not a function when the value is anything else', () => {
    for (const v of ['16px', 'var(--a)', 'min(1px) + min(2px)', 'rgb(0,0,0)', 'clamp(1px, 2px)', 'calc(1px)', 'min(1px,)', 'calc(', '']) {
      expect(parseCssFunction(v), v).toBeNull();
    }
    expect(parseCssFunction(undefined)).toBeNull();
  });
});

describe('formatCssFunction', () => {
  it('writes each function back as CSS', () => {
    expect(formatCssFunction({ fn: 'clamp', args: ['1rem', '2vw', '3rem'], ops: [] })).toBe('clamp(1rem, 2vw, 3rem)');
    expect(formatCssFunction({ fn: 'calc', args: ['100%', '2', '4px'], ops: ['/', '+'] })).toBe('calc(100% / 2 + 4px)');
  });

  it('round-trips every default', () => {
    for (const fn of CSS_FUNCTIONS) {
      const f = { fn, ...DEFAULT_ARGUMENTS[fn] };
      expect(parseCssFunction(formatCssFunction(f))).toEqual(f);
    }
  });

  it('makes defaults that fit the argument count of their function', () => {
    for (const fn of CSS_FUNCTIONS) {
      const n = DEFAULT_ARGUMENTS[fn].args.length;
      expect(n).toBeGreaterThanOrEqual(ARGUMENT_COUNT[fn].min);
      expect(n).toBeLessThanOrEqual(ARGUMENT_COUNT[fn].max);
    }
  });
});

describe('editing', () => {
  const f = parseCssFunction('calc(var(--a) + 4px)')!;

  it('replaces one argument and leaves the rest', () => {
    expect(formatCssFunction(withArgument(f, 1, ' 8px ')!)).toBe('calc(var(--a) + 8px)');
  });

  it('refuses an empty or unbalanced argument and an argument that is not there', () => {
    expect(withArgument(f, 0, '')).toBeNull();
    expect(withArgument(f, 0, 'min(1px')).toBeNull();
    expect(withArgument(f, 5, '1px')).toBeNull();
  });

  it('replaces an operator, only with a real one', () => {
    expect(formatCssFunction(withOperator(f, 0, '*')!)).toBe('calc(var(--a) * 4px)');
    expect(withOperator(f, 0, '%')).toBeNull();
    expect(withOperator(f, 1, '+')).toBeNull();
    expect(withOperator(parseCssFunction('min(1px, 2px)')!, 0, '+')).toBeNull();
  });

  it('says why an argument is no good', () => {
    expect(argumentProblem('4px')).toBeUndefined();
    expect(argumentProblem('min(1px, 2px)')).toBeUndefined();
    expect(argumentProblem('  ')).toMatch(/empty/);
    expect(argumentProblem('(1px')).toMatch(/parentheses/);
    expect(argumentProblem('1px, 2px')).toMatch(/comma/);
  });
});

it('reads a role back to the argument or operator it names', () => {
  expect(roleIndex('arg2')).toEqual({ kind: 'arg', index: 2 });
  expect(roleIndex('op0')).toEqual({ kind: 'op', index: 0 });
  expect(roleIndex('blur')).toBeNull();
});
