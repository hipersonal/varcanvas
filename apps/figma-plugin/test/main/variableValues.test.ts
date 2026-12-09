import { describe, expect, it } from 'vitest';
import { aliasTarget, explicitType, floatKind, inferType, mapLiteral, rgbaToHex, tidy } from '../../src/shared/variableValues';

const v = (resolvedType: string, name = 'x', scopes: string[] = ['ALL_SCOPES']) => ({ resolvedType, name, scopes });

describe('rgbaToHex', () => {
  it('rounds each channel to 8 bits', () => {
    expect(rgbaToHex({ r: 0, g: 0.4313725531101227, b: 1, a: 1 })).toBe('#006eff');
    expect(rgbaToHex({ r: 1, g: 1, b: 1 })).toBe('#ffffff');
    expect(rgbaToHex({ r: 0, g: 0.029754601418972015, b: 0.05000000074505806, a: 1 })).toBe('#00080d');
  });

  it('adds the alpha only when not fully opaque', () => {
    expect(rgbaToHex({ r: 0, g: 0, b: 0, a: 0.5 })).toBe('#00000080');
    expect(rgbaToHex({ r: 0, g: 0, b: 0, a: 1 })).toBe('#000000');
  });

  it('clamps a value outside 0 to 1 (a wide-gamut colour)', () => {
    expect(rgbaToHex({ r: 1.2, g: -0.1, b: 0.5, a: 1 })).toBe('#ff0080');
  });
});

describe('floatKind', () => {
  it('reads scopes first, when a designer set them', () => {
    expect(floatKind('thing', ['CORNER_RADIUS'])).toBe('dimension');
    expect(floatKind('thing', ['FONT_WEIGHT'])).toBe('fontWeight');
    expect(floatKind('spacing-8', ['OPACITY'])).toBe('number');
  });

  it('falls back to the name when every scope is ALL_SCOPES, as in the VarCanvas file', () => {
    expect(floatKind('spacing-8', ['ALL_SCOPES'])).toBe('dimension');
    expect(floatKind('sizes/body-1', ['ALL_SCOPES'])).toBe('dimension');
    expect(floatKind('lineHeights/body-1', ['ALL_SCOPES'])).toBe('dimension');
    expect(floatKind('tokenator/primitive/spacing/Spaciing-0', ['ALL_SCOPES'])).toBe('dimension');
    expect(floatKind('fonts/regular-weight', ['ALL_SCOPES'])).toBe('fontWeight');
    expect(floatKind('surface/opacity', ['ALL_SCOPES'])).toBe('number');
    expect(floatKind('mystery', ['ALL_SCOPES'])).toBe('number');
  });
});

describe('tidy', () => {
  it('drops float noise', () => {
    expect(tidy(0.30000000000000004)).toBe('0.3');
    expect(tidy(8)).toBe('8');
    expect(tidy(0.123456)).toBe('0.1235');
  });
});

describe('mapLiteral', () => {
  it('maps the editable types', () => {
    expect(mapLiteral(v('COLOR'), { r: 1, g: 0, b: 0, a: 1 })).toEqual({ rawValue: '#ff0000', dtcgType: 'color', editable: true });
    expect(mapLiteral(v('FLOAT', 'spacing-8'), 8)).toEqual({ rawValue: '8px', dtcgType: 'dimension', editable: true });
    expect(mapLiteral(v('FLOAT', 'fonts/regular-weight'), 500)).toEqual({ rawValue: '500', dtcgType: 'fontWeight', editable: true });
    expect(mapLiteral(v('STRING', 'Version'), 'v1.0.4')).toEqual({ rawValue: 'v1.0.4', dtcgType: 'string', editable: true });
    expect(mapLiteral(v('STRING', 'fonts/heading-family'), 'Geist').dtcgType).toBe('fontFamily');
  });

  it('shows BOOLEAN, TIMING and EASING, read-only', () => {
    expect(mapLiteral(v('BOOLEAN'), true)).toEqual({ rawValue: 'true', dtcgType: 'boolean', editable: false });
    expect(mapLiteral(v('TIMING'), 0.3)).toEqual({ rawValue: '0.3', dtcgType: 'duration', editable: false });
    expect(mapLiteral(v('EASING'), { type: 'CUSTOM_CUBIC_BEZIER', easingFunctionCubicBezier: { x1: 0.5, y1: 0, x2: 0.5, y2: 1 } }))
      .toEqual({ rawValue: 'cubic-bezier(0.5, 0, 0.5, 1)', dtcgType: 'cubicBezier', editable: false });
    expect(mapLiteral(v('EASING'), { type: 'EASE_IN' })).toEqual({ rawValue: 'EASE_IN', dtcgType: 'cubicBezier', editable: false });
  });

  it('never throws on a type or shape it does not know', () => {
    expect(mapLiteral(v('HOLOGRAM'), 1)).toMatchObject({ editable: false, unsupported: true });
    expect(mapLiteral(v('COLOR'), { color: { r: 0, g: 0, b: 0 }, opacity: { type: 'VARIABLE_ALIAS', id: 'x' } } as never))
      .toMatchObject({ editable: false, unsupported: true });
    expect(mapLiteral(v('FLOAT'), 'not a number' as never)).toMatchObject({ unsupported: true });
  });
});

describe('aliasTarget', () => {
  it('reads a link the way a card shows it, and the CSS way', () => {
    expect(aliasTarget('→ Global/blue-500')).toBe('Global/blue-500');
    expect(aliasTarget('→ blue-500')).toBe('blue-500');
    expect(aliasTarget('-> blue-500')).toBe('blue-500');
    expect(aliasTarget('→--blue-500')).toBe('--blue-500');
    expect(aliasTarget(' var(--blue-500) ')).toBe('--blue-500');
  });
  it('leaves anything else to be a value', () => {
    for (const text of ['#1683ff', '16px', 'blue-500', '→', '-> ']) { expect(aliasTarget(text)).toBeUndefined(); }
  });
});

describe('explicitType', () => {
  it('reads a colour, a number and a quoted string as what they say they are', () => {
    for (const text of ['#ff0000', '#f00', 'rgb(255, 0, 0)']) { expect(explicitType(text)).toBe('COLOR'); }
    for (const text of ['16', '16px', '-2.5', '.5']) { expect(explicitType(text)).toBe('FLOAT'); }
    for (const text of ['"sky"', "'sky'", '""']) { expect(explicitType(text)).toBe('STRING'); }
  });
  it('says nothing for plain words, which could be a typo for any type', () => {
    for (const text of ['sky', 'blueish', '16 px', '', '#xyz']) { expect(explicitType(text)).toBeUndefined(); }
  });
  it('is what a new variable is made from, with text as the fallback', () => {
    expect(inferType('#ff0000')).toBe('COLOR');
    expect(inferType('16px')).toBe('FLOAT');
    expect(inferType('sky')).toBe('STRING');
  });
});
