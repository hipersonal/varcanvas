import { describe, it, expect } from 'vitest';
import { minimapNodeColor } from './Minimap';

describe('minimapNodeColor', () => {
  it('tints a card by its tier', () => {
    expect(minimapNodeColor({ type: 'tokenNode', data: { level: 0 } })).toBe('var(--node-value-color)');
    expect(minimapNodeColor({ type: 'tokenNode', data: { level: 1 } })).toBe('var(--seed-primary)');
  });

  it('draws a file group\'s panel with the transparent token, not as a card', () => {
    expect(minimapNodeColor({ type: 'fileGroupNode', data: { level: 0 } })).toBe('var(--color-transparent)');
  });
});
