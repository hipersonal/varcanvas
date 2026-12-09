import { describe, it, expect } from 'vitest';
import {
  inferDtcgType, displayCategory, categoryFromCss, isCompositeType,
} from '../src/lib/dtcgType';

describe('inferDtcgType — value evidence', () => {
  it('reads colours in every common notation', () => {
    for (const v of ['#fff', '#ffffff', '#ffffffcc', 'rgb(0 0 0)', 'rgba(0,0,0,.5)',
                     'hsl(210 5% 20%)', 'oklch(70% .1 250)', 'transparent', 'currentColor']) {
      expect(inferDtcgType('--x', v)).toBe('color');
    }
  });

  it('separates dimension from number', () => {
    expect(inferDtcgType('--gap', '8px')).toBe('dimension');
    expect(inferDtcgType('--gap', '0.5rem')).toBe('dimension');
    expect(inferDtcgType('--ratio', '1.5')).toBe('number');
  });

  it('uses the name only where the value is ambiguous', () => {
    expect(inferDtcgType('--font-h1-weight', '700')).toBe('fontWeight');
    expect(inferDtcgType('--z-index-modal', '2')).toBe('number');
  });

  it('recognises font stacks and duration', () => {
    expect(inferDtcgType('--ff', "'Inter', sans-serif")).toBe('fontFamily');
    expect(inferDtcgType('--font-family-body', 'Helvetica')).toBe('fontFamily');
    expect(inferDtcgType('--dur', '200ms')).toBe('duration');
  });

  it('recognises a shadow rather than calling it a string', () => {
    expect(inferDtcgType('--shadow-modal', '0px 8px 8px 0px #0002')).toBe('shadow');
    expect(inferDtcgType('--shadow-inset', 'inset 0 -2px 4px rgba(0,0,0,.17)')).toBe('shadow');
  });

  it('recognises a shadow with a referenced or leading colour (VAR-160)', () => {
    expect(inferDtcgType('--card-2', '0px 10px 15px -3px var(--shadow-color)')).toBe('shadow');
    expect(inferDtcgType('--glow', 'red 0 0 4px')).toBe('shadow');
  });

  it('does not read lengths alone as a shadow unless the name says so', () => {
    expect(inferDtcgType('--padding-card', '0 2px 4px 8px')).not.toBe('shadow');
    expect(inferDtcgType('--elevation-1', '0 2px 4px')).toBe('shadow');
  });

  it('reads only quoted text as a String (VAR-174)', () => {
    expect(inferDtcgType('--label-save', '"Save changes"')).toBe('string');
    expect(inferDtcgType('--label-save', "'Save'")).toBe('string');
  });

  it('leaves anything unrecognised untyped, not string', () => {
    expect(inferDtcgType('--label-save', 'Save changes')).toBeUndefined();
    expect(inferDtcgType('--cursor', 'pointer')).toBeUndefined();
  });

  it('recognises a font shorthand as typography (VAR-159)', () => {
    expect(inferDtcgType('--font-body', 'italic 700 16px/1.5 Inter, sans-serif')).toBe('typography');
    expect(inferDtcgType('--anything', '16px Inter, sans-serif')).toBe('typography');
    expect(inferDtcgType('--font-body', 'var(--fs-body) / var(--lh-body) var(--ff-primary)')).toBe('typography');
  });

  it('needs a font-ish name before reading two bare references as a font', () => {
    expect(inferDtcgType('--pair', 'var(--a) var(--b)')).toBeUndefined();
    expect(inferDtcgType('--font-caption', 'var(--fs) var(--ff)')).toBe('typography');
  });

  it('types a named weight on a weight-named token', () => {
    expect(inferDtcgType('--heading-weight', 'semi-bold')).toBe('fontWeight');
  });
});

describe('displayCategory', () => {
  it('maps the unambiguous types', () => {
    expect(displayCategory('color')).toBe('color');
    expect(displayCategory('gradient')).toBe('color');
    expect(displayCategory('fontFamily')).toBe('text');
    expect(displayCategory('fontWeight')).toBe('text');
    expect(displayCategory('typography')).toBe('text');
  });

  it('splits dimension on the name — a font size is text, a gap is spacing', () => {
    expect(displayCategory('dimension', '--font-h1-size')).toBe('text');
    expect(displayCategory('dimension', '--gap-md')).toBe('spacing');
  });

  it('leaves a bare number uncategorised unless the name is textual', () => {
    // Global numerics are context-agnostic (VAR-130, 2026-09-22).
    expect(displayCategory('number', '--space-4')).toBeUndefined();
    expect(displayCategory('number', '--line-height-body')).toBe('text');
  });

  it('defers composites to the caller', () => {
    expect(displayCategory('shadow', '--shadow-modal')).toBeUndefined();
    expect(displayCategory('border', '--border-card')).toBeUndefined();
  });
});

describe('categoryFromCss — display category end to end', () => {
  it('prefers value evidence over the name', () => {
    // Named like a colour, valued like a length: the value wins.
    expect(categoryFromCss('--brand-gap', '8px')).toBe('spacing');
    expect(categoryFromCss('--spacing-weird', '#fff')).toBe('color');
  });

  it('falls back to the name when the value carries no signal', () => {
    expect(categoryFromCss('--surface-app', 'var(--shade-neutral-25)')).toBe('color');
    expect(categoryFromCss('--shadow-modal', '0 8px 8px #0002')).toBe('color');
    expect(categoryFromCss('--gap-md', 'var(--space-8)')).toBe('spacing');
  });

  it('returns undefined when neither name nor value says anything', () => {
    expect(categoryFromCss('--z-index-modal', '2')).toBeUndefined();
  });
});

describe('isCompositeType', () => {
  it('knows which types need an object value', () => {
    expect(isCompositeType('shadow')).toBe(true);
    expect(isCompositeType('typography')).toBe(true);
    expect(isCompositeType('color')).toBe(false);
    expect(isCompositeType(undefined)).toBe(false);
  });
});
