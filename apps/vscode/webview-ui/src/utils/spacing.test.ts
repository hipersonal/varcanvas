import { describe, it, expect } from 'vitest';
import { generateSpacingScale, formatSpacingValue } from './spacing';

describe('generateSpacingScale — geometric (default)', () => {
  it('reproduces the original hardcoded power-of-two scale with default params', () => {
    const steps = generateSpacingScale(1, 8, 'geometric');
    expect(steps.map(s => s.step)).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
    expect(steps.map(s => s.value)).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
  });

  it('applies a custom ratio', () => {
    const steps = generateSpacingScale(2, 4, 'geometric', { ratio: 3 });
    expect(steps.map(s => s.value)).toEqual([2, 6, 18, 54]);
  });

  it('runs smallest → largest', () => {
    const steps = generateSpacingScale(1, 8, 'geometric');
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i].value).toBeGreaterThan(steps[i - 1].value);
    }
  });
});

describe('generateSpacingScale — linear', () => {
  it('produces base * (i + 1)', () => {
    const steps = generateSpacingScale(4, 5, 'linear');
    expect(steps.map(s => s.value)).toEqual([4, 8, 12, 16, 20]);
  });
});

describe('generateSpacingScale — fibonacci', () => {
  it('produces a Fibonacci-like sequence scaled by base', () => {
    const steps = generateSpacingScale(1, 8, 'fibonacci');
    expect(steps.map(s => s.value)).toEqual([1, 2, 3, 5, 8, 13, 21, 34]);
  });

  it('never repeats a step number, even with a fractional base', () => {
    // 0.25 * [1,2,3,5,8,...] = [0.25, 0.5, 0.75, 1.25, 2, ...] — several round
    // to the same integer; step numbers must still come out strictly increasing.
    const steps = generateSpacingScale(0.25, 8, 'fibonacci');
    const stepNumbers = steps.map(s => s.step);
    expect(new Set(stepNumbers).size).toBe(stepNumbers.length);
    for (let i = 1; i < stepNumbers.length; i++) {
      expect(stepNumbers[i]).toBeGreaterThan(stepNumbers[i - 1]);
    }
  });
});

describe('generateSpacingScale — edge cases', () => {
  it('returns nothing for a zero or negative count', () => {
    expect(generateSpacingScale(1, 0, 'geometric')).toEqual([]);
    expect(generateSpacingScale(1, -3, 'geometric')).toEqual([]);
  });

  it('returns nothing for a non-positive base', () => {
    expect(generateSpacingScale(0, 8, 'geometric')).toEqual([]);
    expect(generateSpacingScale(-1, 8, 'linear')).toEqual([]);
  });

  it('handles a single-step scale', () => {
    expect(generateSpacingScale(1, 1, 'geometric')).toEqual([{ step: 1, value: 1 }]);
  });
});

describe('formatSpacingValue', () => {
  it('rounds px to an integer', () => {
    expect(formatSpacingValue(8, 'px')).toBe('8px');
    expect(formatSpacingValue(7.6, 'px')).toBe('8px');
  });

  it('keeps up to 3 decimals for rem/em, trimming trailing zeros', () => {
    expect(formatSpacingValue(0.25, 'rem')).toBe('0.25rem');
    expect(formatSpacingValue(1, 'rem')).toBe('1rem');
    expect(formatSpacingValue(0.3333333, 'em')).toBe('0.333em');
  });
});
