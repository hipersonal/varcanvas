import { describe, it, expect } from 'vitest';
import {
  alphaPercent, applyColorModifier, channelShift, evalChannel, formatColorModifier, modifierPart,
  modifierPartProblem, parseColorModifier, withModifierPart,
} from '../src/lib/colorModifier';

describe('parseColorModifier', () => {
  it('reads the source colour and the three channels', () => {
    expect(parseColorModifier('rgb(from var(--brand) r g b)')).toEqual({ from: 'var(--brand)', r: 'r', g: 'g', b: 'b' });
  });

  it('reads an alpha after the slash, with or without space around it', () => {
    expect(parseColorModifier('rgb(from var(--brand) r g b / 50%)')?.alpha).toBe('50%');
    expect(parseColorModifier('rgb(from #3b82f6 r g b/0.4)')?.alpha).toBe('0.4');
  });

  it('keeps a calc() channel and a nested colour whole', () => {
    expect(parseColorModifier('rgb(from rgb(10 20 30) calc(r + 40) g calc(b * 0.5))'))
      .toEqual({ from: 'rgb(10 20 30)', r: 'calc(r + 40)', g: 'g', b: 'calc(b * 0.5)' });
  });

  it('accepts rgba() and any case', () => {
    expect(parseColorModifier('RGBA(FROM var(--a) r g b / alpha)')?.from).toBe('var(--a)');
  });

  it('is null for anything that is not a whole relative rgb() colour', () => {
    expect(parseColorModifier('rgb(10 20 30)')).toBeNull();
    expect(parseColorModifier('rgb(from var(--a) r g)')).toBeNull();
    expect(parseColorModifier('rgb(from var(--a) r g b / 1 / 2)')).toBeNull();
    expect(parseColorModifier('hsl(from var(--a) h s l)')).toBeNull();
    expect(parseColorModifier('rgb(from var(--a) r g b) extra')).toBeNull();
    expect(parseColorModifier(undefined)).toBeNull();
  });
});

describe('formatColorModifier', () => {
  it('round-trips what it reads', () => {
    for (const v of ['rgb(from var(--brand) r g b / 50%)', 'rgb(from #fff calc(r - 20) g b)']) {
      expect(formatColorModifier(parseColorModifier(v)!)).toBe(v);
    }
  });

  it('leaves out an alpha that keeps the source\'s', () => {
    expect(formatColorModifier({ from: 'var(--a)', r: 'r', g: 'g', b: 'b', alpha: 'alpha' })).toBe('rgb(from var(--a) r g b)');
  });
});

describe('editing one parameter', () => {
  const m = parseColorModifier('rgb(from var(--brand) r g b)')!;

  it('replaces the one it names, and adds an alpha', () => {
    expect(formatColorModifier(withModifierPart(m, 'from', 'var(--accent)')!)).toBe('rgb(from var(--accent) r g b)');
    expect(formatColorModifier(withModifierPart(m, 'alpha', 'var(--opacity-50)')!)).toBe('rgb(from var(--brand) r g b / var(--opacity-50))');
  });

  it('refuses an empty, unbalanced or multi-word value, and an unknown role', () => {
    expect(withModifierPart(m, 'r', '')).toBeNull();
    expect(withModifierPart(m, 'r', 'calc(r + 1')).toBeNull();
    expect(withModifierPart(m, 'r', 'r + 1')).toBeNull();
    expect(withModifierPart(m, 'h', '10')).toBeNull();
    expect(modifierPartProblem('from', '')).toMatch(/colour/);
  });

  it('reads an alpha left out as the keyword that keeps it', () => {
    expect(modifierPart(m, 'alpha')).toBe('alpha');
  });
});

describe('writing a change', () => {
  it('writes a channel shift, and the channel itself for none', () => {
    expect(channelShift('r', 40)).toBe('calc(r + 40)');
    expect(channelShift('g', -12)).toBe('calc(g - 12)');
    expect(channelShift('b', 0)).toBe('b');
  });

  it('writes an opacity as a percentage, and full opacity as keeping the source\'s', () => {
    expect(alphaPercent(50)).toBe('50%');
    expect(alphaPercent(100)).toBe('alpha');
  });
});

describe('working out the result', () => {
  const blue = { r: 59, g: 130, b: 246, alpha: 1 };

  it('evaluates channels, numbers, percentages and calc()', () => {
    expect(evalChannel('r', blue, 255)).toBe(59);
    expect(evalChannel('calc(r + 40)', blue, 255)).toBe(99);
    expect(evalChannel('calc((g - 30) * 2)', blue, 255)).toBe(200);
    expect(evalChannel('50%', blue, 255)).toBe(127.5);
    expect(evalChannel('50%', blue, 1)).toBe(0.5);
    expect(evalChannel('calc(alpha / 4)', blue, 1)).toBe(0.25);
  });

  it('follows a var() through the lookup it is given', () => {
    const resolve = (ref: string) => ({ '--opacity-40': '0.4', '--step': 'var(--opacity-40)' } as Record<string, string>)[ref];
    expect(evalChannel('var(--step)', blue, 1, resolve)).toBe(0.4);
    expect(evalChannel('var(--missing)', blue, 1, resolve)).toBeUndefined();
  });

  it('is undefined for what it cannot read', () => {
    expect(evalChannel('calc(r +)', blue, 255)).toBeUndefined();
    expect(evalChannel('h', blue, 255)).toBeUndefined();
    expect(evalChannel('calc(r / 0)', blue, 255)).toBeUndefined();
  });

  it('applies every channel, keeping the result in range', () => {
    const m = parseColorModifier('rgb(from var(--blue) calc(r + 250) g b / 40%)')!;
    expect(applyColorModifier(m, blue)).toEqual({ r: 255, g: 130, b: 246, alpha: 0.4 });
  });
});
