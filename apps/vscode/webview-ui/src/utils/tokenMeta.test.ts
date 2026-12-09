import { describe, it, expect } from 'vitest';
import { canLinkTypes } from './tokenMeta';

describe('canLinkTypes (TOK-36)', () => {
  it('links tokens of the same type', () => {
    for (const t of ['color', 'text', 'spacing']) { expect(canLinkTypes(t, t)).toBe(true); }
  });

  it('links numerical and font tokens, in either direction', () => {
    expect(canLinkTypes('spacing', 'text')).toBe(true);
    expect(canLinkTypes('text', 'spacing')).toBe(true);
  });

  it('keeps a colour for colours only', () => {
    for (const other of ['text', 'spacing']) {
      expect(canLinkTypes('color', other)).toBe(false);
      expect(canLinkTypes(other, 'color')).toBe(false);
    }
  });

  it('links a token with no known type to anything', () => {
    expect(canLinkTypes(undefined, 'color')).toBe(true);
    expect(canLinkTypes('spacing', undefined)).toBe(true);
    expect(canLinkTypes(undefined, undefined)).toBe(true);
  });
});
