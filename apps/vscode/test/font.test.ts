import { describe, it, expect } from 'vitest';
import { checkFontWeight, fontToDtcg, formatFont, parseFont, withFontField } from '../src/lib/font';
import { setTokenExtension } from '../src/lib/jsonEdit';
import { typographyToCss } from '../src/lib/sdReader';

describe('parseFont', () => {
  it('reads every field of a full shorthand', () => {
    expect(parseFont('italic 700 16px/1.5 Inter, sans-serif')).toEqual({
      fontStyle: 'italic', fontWeight: '700', fontSize: '16px', lineHeight: '1.5',
      fontFamily: 'Inter, sans-serif', extras: [], slashSpaced: false,
    });
  });

  it('reads the VAR-130 example, all references', () => {
    expect(parseFont('var(--fs-body) / var(--lh-body) var(--ff-primary)')).toMatchObject({
      fontSize: 'var(--fs-body)', lineHeight: 'var(--lh-body)', fontFamily: 'var(--ff-primary)', slashSpaced: true,
    });
  });

  it('reads size and family alone, and variant keywords', () => {
    expect(parseFont('16px Arial')).toMatchObject({ fontSize: '16px', fontFamily: 'Arial' });
    expect(parseFont('small-caps bold 1rem "Helvetica Neue", serif'))
      .toMatchObject({ extras: ['small-caps'], fontWeight: 'bold', fontFamily: '"Helvetica Neue", serif' });
  });

  it('places references before the size by name, then by position', () => {
    expect(parseFont('var(--font-style) var(--fw) 1rem/1.2 Inter')).toMatchObject({ fontStyle: 'var(--font-style)', fontWeight: 'var(--fw)' });
    expect(parseFont('var(--fw) var(--fs) var(--ff)')).toMatchObject({ fontWeight: 'var(--fw)', fontSize: 'var(--fs)', fontFamily: 'var(--ff)' });
  });

  it('refuses a DTCG-only weight name, which CSS cannot read', () => {
    expect(parseFont('semi-bold 16px Arial')).toBeNull();
  });

  it('is null for things that are not a font', () => {
    for (const v of ['', 'Inter, sans-serif', '16px', 'var(--font-body)', 'inherit', '0 2px 4px red', 'banana 16px Arial', '16px 12px']) {
      expect(parseFont(v)).toBeNull();
    }
  });
});

describe('formatFont', () => {
  it('round-trips what the author wrote', () => {
    for (const v of [
      'italic 700 16px/1.5 Inter, sans-serif',
      'var(--fs-body) / var(--lh-body) var(--ff-primary)',
      '16px Arial',
      'oblique 10deg 500 1rem/24px system-ui',
    ]) {
      expect(formatFont(parseFont(v)!)).toBe(v);
    }
  });

  it('adds or drops an optional field', () => {
    const f = parseFont('16px/1.5 Inter')!;
    expect(formatFont(withFontField(f, 'fontStyle', 'italic'))).toBe('italic 16px/1.5 Inter');
    expect(formatFont(withFontField(f, 'lineHeight', ''))).toBe('16px Inter');
    expect(formatFont(withFontField(f, 'fontSize', ''))).toBe('16px/1.5 Inter');   // required: unchanged
  });
});

describe('checkFontWeight', () => {
  it('accepts numbers and CSS names as typed', () => {
    expect(checkFontWeight('650')).toEqual({ ok: true, value: '650' });
    expect(checkFontWeight('Bold')).toEqual({ ok: true, value: 'bold' });
    expect(checkFontWeight('var(--w)')).toEqual({ ok: true, value: 'var(--w)' });
  });

  it('writes DTCG-only names as numbers, since CSS would not read them', () => {
    expect(checkFontWeight('semi-bold')).toEqual({ ok: true, value: '600' });
    expect(checkFontWeight('extra-black')).toEqual({ ok: true, value: '950' });
  });

  it('refuses relative and global keywords, and out-of-range numbers', () => {
    for (const v of ['bolder', 'lighter', 'inherit', '0', '1001', 'heavyish']) {
      expect(checkFontWeight(v).ok).toBe(false);
    }
  });
});

describe('fontToDtcg', () => {
  const alias = (n: string) => ({ '--ff-primary': '{font.family.primary}' } as Record<string, string>)[n];

  it('writes numbers for weight and unitless line-height, aliases for references', () => {
    expect(fontToDtcg(parseFont('italic bold 16px/1.5 var(--ff-primary)')!, alias, '0.02em')).toEqual({
      fontFamily: '{font.family.primary}', fontSize: '16px', fontWeight: 700, lineHeight: 1.5, letterSpacing: '0.02em',
    });
  });

  it('leaves out fields the source left out', () => {
    expect(fontToDtcg(parseFont('16px Arial')!, alias)).toEqual({ fontFamily: 'Arial', fontSize: '16px' });
  });
});

// ── JSON side ───────────────────────────────────────────────────────────────


describe('typographyToCss', () => {
  it('writes the shorthand with style from $extensions, numbers for DTCG-only weight names', () => {
    expect(typographyToCss({ fontFamily: ['Helvetica Neue', 'sans-serif'], fontSize: '16px', fontWeight: 'semi-bold', lineHeight: 1.5 }, 'italic'))
      .toBe('italic 600 16px/1.5 "Helvetica Neue", sans-serif');
  });

  it('keeps references as var()', () => {
    expect(typographyToCss({ fontFamily: 'var(--ff)', fontSize: 'var(--fs)', fontWeight: 700 }))
      .toBe('700 var(--fs) var(--ff)');
  });
});

describe('setTokenExtension', () => {
  const file = JSON.stringify({ font: { body: { $type: 'typography', $value: {} } } }, null, 2);

  it('adds and removes the style key, tidying empty containers', () => {
    const withStyle = setTokenExtension(file, ['font', 'body'], 'fontStyle', 'italic');
    expect(JSON.parse(withStyle).font.body.$extensions).toEqual({ 'net.lonko.varcanvas': { fontStyle: 'italic' } });
    expect(JSON.parse(setTokenExtension(withStyle, ['font', 'body'], 'fontStyle', undefined)).font.body.$extensions).toBeUndefined();
  });

  it('leaves the file alone when there is nothing to remove', () => {
    expect(setTokenExtension(file, ['font', 'body'], 'fontStyle', undefined)).toBe(file);
  });
});
