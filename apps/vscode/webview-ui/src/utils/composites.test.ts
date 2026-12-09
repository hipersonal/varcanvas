import { describe, it, expect } from 'vitest';
import { compositeOf } from './composites';

const cssFont  = { rawValue: 'italic 700 16px/1.5 var(--ff-body)', dtcgType: 'typography' };
const jsonFont = { ...cssFont, jsonFile: 'tokens/font.json', compositeFields: { letterSpacing: '0.02em' } };

describe('compositeOf — font (VAR-159)', () => {
  it('has a row per field, the reference on the family row', () => {
    const m = compositeOf(cssFont)!;
    expect(m.dtcgType).toBe('typography');
    expect(m.parts.map(p => p.label)).toEqual(['font-family', 'font-size', 'font-weight', 'line-height', 'font-style']);
    expect(m.refEdges).toEqual([{ ref: '--ff-body', role: 'fontFamily' }]);
  });

  it('adds letter-spacing only for a JSON token, as a side field', () => {
    const m = compositeOf(jsonFont)!;
    expect(m.parts.find(p => p.role === 'letterSpacing')).toMatchObject({ value: '0.02em' });
    expect(m.isSideField('letterSpacing')).toBe(true);
    expect(m.withPart('letterSpacing', '1px')).toBeNull();
  });

  it('shows what CSS assumes for fields left out', () => {
    const m = compositeOf({ rawValue: '16px Arial', dtcgType: 'typography' })!;
    expect(m.parts.find(p => p.role === 'lineHeight')?.value).toBe('normal');
  });

  it('rewrites one field of the shorthand', () => {
    expect(compositeOf(cssFont)!.withPart('fontSize', '18px')).toBe('italic 700 18px/1.5 var(--ff-body)');
  });

  it('checks weights and styles, turning DTCG names into numbers', () => {
    const m = compositeOf(cssFont)!;
    expect(m.check('fontWeight', 'semi-bold')).toEqual({ ok: true, value: '600' });
    expect(m.check('fontWeight', 'bolder').ok).toBe(false);
    expect(m.check('fontStyle', 'slanted').ok).toBe(false);
    expect(m.check('fontSize', '').ok).toBe(false);
  });

  it('binds sizes from text or spacing tokens, the rest from text only', () => {
    const m = compositeOf(cssFont)!;
    expect(m.accepts('fontSize', 'spacing')).toBe(true);
    expect(m.accepts('fontFamily', 'spacing')).toBe(false);
    expect(m.accepts('fontWeight', 'color')).toBe(false);
  });
});

describe('compositeOf — shadow still works through the same model', () => {
  it('reads a shadow and leaves ordinary tokens alone', () => {
    expect(compositeOf({ rawValue: '0 1px 2px red', dtcgType: 'shadow' })?.dtcgType).toBe('shadow');
    expect(compositeOf({ rawValue: 'var(--font-body)', dtcgType: 'typography' })).toBeNull();
    expect(compositeOf({ rawValue: '"Save"', dtcgType: 'string' })).toBeNull();
  });
});

describe('compositeOf — CSS functions (VAR-219)', () => {
  const css = (rawValue: string) => ({ rawValue, dtcgType: 'dimension' });

  it('draws clamp as three named rows, a reference on the row it feeds', () => {
    const m = compositeOf(css('clamp(1rem, var(--fluid), 2rem)'))!;
    expect(m.dtcgType).toBe('cssFunction');
    expect(m.parts.map(p => p.label)).toEqual(['minimum', 'preferred', 'maximum']);
    expect(m.parts[1]).toMatchObject({ role: 'arg1', ref: '--fluid' });
    expect(m.refEdges).toEqual([{ ref: '--fluid', role: 'arg1' }]);
  });

  it('numbers the arguments of min, max and calc', () => {
    expect(compositeOf(css('min(100%, 960px)'))!.parts.map(p => p.label)).toEqual(['argument 1', 'argument 2']);
    expect(compositeOf(css('calc(1px + 2px)'))!.parts.map(p => p.label)).toEqual(['operand 1', 'operator', 'operand 2']);
  });

  it('puts a calc operator between its operands, as a row that cannot be connected', () => {
    const op = compositeOf(css('calc(var(--a) * 2)'))!.parts.find(p => p.role === 'op0');
    expect(op).toMatchObject({ value: '*', literal: true });
  });

  it('writes an edited argument back as CSS', () => {
    const m = compositeOf(css('clamp(1rem, 2vw, 2rem)'))!;
    expect(m.withPart('arg1', 'var(--fluid)')).toBe('clamp(1rem, var(--fluid), 2rem)');
    expect(m.withPart('arg9', '1px')).toBeNull();
    expect(m.withPart('blur', '1px')).toBeNull();
  });

  it('writes an edited calc operator back, and only a real one', () => {
    const m = compositeOf(css('calc(1px + 2px)'))!;
    expect(m.withPart('op0', '*')).toBe('calc(1px * 2px)');
    expect(m.check('op0', '%')).toMatchObject({ ok: false });
    expect(m.check('op0', '/')).toMatchObject({ ok: true });
  });

  it('refuses an empty argument or one that holds a comma', () => {
    const m = compositeOf(css('min(1px, 2px)'))!;
    expect(m.check('arg0', '')).toMatchObject({ ok: false });
    expect(m.check('arg0', '1px, 2px')).toMatchObject({ ok: false });
    expect(m.check('arg0', 'calc(1px + 2px)')).toMatchObject({ ok: true });
  });

  it('takes a length, a percentage or a number on an argument, not a colour or text, and nothing on an operator', () => {
    const m = compositeOf(css('calc(1px + 2px)'))!;
    expect(m.accepts('arg0', undefined)).toBe(true);
    expect(m.accepts('arg0', 'spacing')).toBe(true);
    expect(m.accepts('arg0', 'color')).toBe(false);
    expect(m.accepts('arg0', 'text')).toBe(false);
    expect(m.accepts('op0', 'spacing')).toBe(false);
  });

  it('leaves an ordinary value, an alias and a value that merely contains a function as plain cards', () => {
    for (const v of ['16px', 'var(--a)', '1px + min(1px, 2px)', 'clamp(1px, 2px)']) { expect(compositeOf(css(v)), v).toBeNull(); }
  });
});

describe('compositeOf — colour modifiers', () => {
  const css = (rawValue: string) => ({ rawValue, dtcgType: 'color' });

  it('draws the colour and each channel as a row, a reference on the row it feeds', () => {
    const m = compositeOf(css('rgb(from var(--brand) r g b / var(--opacity-50))'))!;
    expect(m.dtcgType).toBe('colorModifier');
    expect(m.parts.map(p => p.label)).toEqual(['colour', 'red', 'green', 'blue', 'alpha']);
    expect(m.parts[0]).toMatchObject({ role: 'from', ref: '--brand' });
    expect(m.parts[1]).toMatchObject({ role: 'r', value: 'r' });
    expect(m.refEdges).toEqual([{ ref: '--brand', role: 'from' }, { ref: '--opacity-50', role: 'alpha' }]);
  });

  it('shows an alpha left out as keeping the source\'s, and writes one when it is set', () => {
    const m = compositeOf(css('rgb(from var(--brand) r g b)'))!;
    expect(m.parts[4]).toMatchObject({ role: 'alpha', value: 'alpha' });
    expect(m.withPart('alpha', '40%')).toBe('rgb(from var(--brand) r g b / 40%)');
    expect(m.withPart('r', 'calc(r + 20)')).toBe('rgb(from var(--brand) calc(r + 20) g b)');
  });

  it('takes a colour on the colour row and a number on a channel', () => {
    const m = compositeOf(css('rgb(from var(--brand) r g b)'))!;
    expect(m.accepts('from', 'color')).toBe(true);
    expect(m.accepts('from', 'spacing')).toBe(false);
    expect(m.accepts('alpha', 'spacing')).toBe(true);
    expect(m.accepts('alpha', 'color')).toBe(false);
  });

  it('refuses an empty colour, and unbinds a channel to keeping the source\'s', () => {
    const m = compositeOf(css('rgb(from var(--brand) r g b)'))!;
    expect(m.check('from', '')).toMatchObject({ ok: false });
    expect(m.fallback('g')).toBe('g');
    expect(m.fallback('alpha')).toBe('alpha');
  });

  it('leaves a plain rgb() colour as an ordinary card', () => {
    expect(compositeOf(css('rgb(10 20 30 / 50%)'))).toBeNull();
  });
});
