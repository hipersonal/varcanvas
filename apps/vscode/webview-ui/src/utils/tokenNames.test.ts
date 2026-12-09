import { describe, it, expect } from 'vitest';
import { uniqueCopyName } from './tokenNames';

describe('uniqueCopyName', () => {
  it('adds -copy, then numbers it when that is taken', () => {
    expect(uniqueCopyName('--brand', new Set(['--brand']))).toBe('--brand-copy');
    expect(uniqueCopyName('--brand', new Set(['--brand', '--brand-copy']))).toBe('--brand-copy-2');
    expect(uniqueCopyName('--brand', new Set(['--brand-copy', '--brand-copy-2']))).toBe('--brand-copy-3');
  });
});
