import { describe, it, expect } from 'vitest';
import { inlineDeletedRefs, inlineRef, literalValue, pasteUnderSet, readsToken, unlinkInText } from '../src/lib/setMembers';

describe('inlineRef', () => {
  it('replaces the reference, with or without a fallback', () => {
    expect(inlineRef('var(--a)', '--a', '#fff')).toBe('#fff');
    expect(inlineRef('var(--a, red)', '--a', '#fff')).toBe('#fff');
    expect(inlineRef('0 1px 2px var( --a )', '--a', '#fff')).toBe('0 1px 2px #fff');
  });

  it('leaves other references alone, and reaches into a fallback', () => {
    expect(inlineRef('var(--ab)', '--a', '#fff')).toBe('var(--ab)');
    expect(inlineRef('var(--b, var(--a))', '--a', '#fff')).toBe('var(--b, #fff)');
    expect(inlineRef('color-mix(in srgb, var(--a), var(--b) 20%)', '--a', '#fff')).toBe('color-mix(in srgb, #fff, var(--b) 20%)');
  });

  it('knows which values read a token', () => {
    expect(readsToken('calc(var(--a) * 2)', '--a')).toBe(true);
    expect(readsToken('var(--a-2)', '--a')).toBe(false);
  });
});

describe('literalValue', () => {
  const values: Record<string, Record<string, string>> = {
    '--blue':  { ':root': '#00f' },
    '--brand': { ':root': 'var(--blue)', '[data-theme="dark"]': '#88f' },
    '--loop':  { ':root': 'var(--loop)' },
    '--safe':  { ':root': 'var(--missing, 4px)' },
  };
  const valueOf = (name: string, scope: string) => values[name]?.[scope] ?? values[name]?.[':root'];

  it('follows references to the value they end in, in the scope asked', () => {
    expect(literalValue('--brand', ':root', valueOf)).toBe('#00f');
    expect(literalValue('--brand', '[data-theme="dark"]', valueOf)).toBe('#88f');
  });

  it('takes the fallback of a reference it cannot follow, and stops at a loop', () => {
    expect(literalValue('--safe', ':root', valueOf)).toBe('4px');
    expect(literalValue('--loop', ':root', valueOf)).toBe('var(--loop)');
    expect(literalValue('--nope', ':root', valueOf)).toBeUndefined();
  });
});

describe('inlineDeletedRefs', () => {
  const css = [
    ':root {',
    '  --brand-500: #00f;',
    '  --btn-bg: var(--brand-500);',
    '  --ring: 0 0 0 2px var(--brand-500); /* focus */',
    '}',
    '[data-theme="dark"] {',
    '  --btn-bg: var(--brand-500);',
    '}',
  ].join('\n');

  it('writes the deleted value in each scope where it was read, and nothing else', () => {
    const out = inlineDeletedRefs(css, '--brand-500', scope => (scope === ':root' ? '#00f' : '#88f'));
    expect(out).toBe([
      ':root {',
      '  --brand-500: #00f;',
      '  --btn-bg: #00f;',
      '  --ring: 0 0 0 2px #00f; /* focus */',
      '}',
      '[data-theme="dark"] {',
      '  --btn-bg: #88f;',
      '}',
    ].join('\n'));
  });
});

describe('unlinkInText', () => {
  const css = [
    ':root {',
    '  --brand-100: #eef;',
    '  --brand-500: #00f;',
    '  --brand-900: #003;',
    '  --other: 1px;',
    '}',
  ].join('\n');

  it('moves the member under the set with one blank line between', () => {
    expect(unlinkInText(css, '--brand-500', ['--brand-100', '--brand-900'], ':root')).toBe([
      ':root {',
      '  --brand-100: #eef;',
      '  --brand-900: #003;',
      '',
      '  --brand-500: #00f;',
      '  --other: 1px;',
      '}',
    ].join('\n'));
  });

  it('opens a blank line under the last member when it is the last one', () => {
    expect(unlinkInText(css, '--brand-900', ['--brand-100', '--brand-500'], ':root')).toBe([
      ':root {',
      '  --brand-100: #eef;',
      '  --brand-500: #00f;',
      '',
      '  --brand-900: #003;',
      '  --other: 1px;',
      '}',
    ].join('\n'));
  });

  it('does nothing in a scope that does not hold both', () => {
    expect(unlinkInText(css, '--brand-500', ['--brand-100'], '[data-theme="dark"]')).toBeNull();
    expect(unlinkInText(css, '--nope', ['--brand-100'], ':root')).toBeNull();
  });

  it('pastes a member cut from another file under the set', () => {
    const out = pasteUnderSet(css, { name: '--brand-050', indent: '  ', lines: ['  --brand-050: #fff;'] }, ['--brand-100', '--brand-500', '--brand-900'], ':root');
    expect(out?.split('\n').slice(3, 6)).toEqual(['  --brand-900: #003;', '', '  --brand-050: #fff;']);
  });
});
