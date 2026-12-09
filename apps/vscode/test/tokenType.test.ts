// Value-first category inference — a change in value changes the category.
import { describe, it, expect } from 'vitest';
import { inferTokenType } from '../src/tokenParser';

describe('inferTokenType — value wins over name', () => {
  it('re-categorises when the value type changes', () => {
    // Same token name, three different values → three categories
    expect(inferTokenType('--brand-thing', '#1683ff')).toBe('color');
    expect(inferTokenType('--brand-thing', '8px')).toBe('spacing');
    expect(inferTokenType('--brand-thing', "'Inter', sans-serif")).toBe('text');
  });

  it('detects color values', () => {
    expect(inferTokenType('--x', '#fff')).toBe('color');
    expect(inferTokenType('--x', 'rgba(0,0,0,0.5)')).toBe('color');
    expect(inferTokenType('--x', 'hsl(215, 12%, 28%)')).toBe('color');
    expect(inferTokenType('--x', 'transparent')).toBe('color');
  });

  it('detects dimension values as spacing', () => {
    expect(inferTokenType('--x', '8px')).toBe('spacing');
    expect(inferTokenType('--x', '0.5rem')).toBe('spacing');
    expect(inferTokenType('--x', '-2px')).toBe('spacing');
    expect(inferTokenType('--x', '100%')).toBe('spacing');
  });

  it('detects font stacks as text', () => {
    expect(inferTokenType('--x', 'Inter, sans-serif')).toBe('text');
    expect(inferTokenType('--x', "'JetBrains Mono', monospace")).toBe('text');
  });

  it('falls back to name patterns for refs and composite values', () => {
    expect(inferTokenType('--surface-app', 'var(--shade-neutral-25)')).toBe('color');
    expect(inferTokenType('--font-h1-family', 'var(--font-base)')).toBe('text');
    expect(inferTokenType('--spacing-8', 'var(--space2-8)')).toBe('spacing');
    expect(inferTokenType('--mystery', 'var(--other)')).toBeUndefined();
  });

  it('bare numbers stay name-inferred (weights vs strokes are ambiguous)', () => {
    expect(inferTokenType('--font-h1-weight', '700')).toBe('text');
    expect(inferTokenType('--z-index-modal', '2')).toBeUndefined();
  });
});
