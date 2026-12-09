import { describe, it, expect } from 'vitest';
import { clampToBounds } from './dragBounds';

const box = { width: 100, height: 48 };
const container = { width: 800, height: 500 };
const gap = 16;

describe('clampToBounds', () => {
  it('leaves a position that is already inside the gap unchanged', () => {
    expect(clampToBounds({ x: 200, y: 100 }, box, container, gap)).toEqual({ x: 200, y: 100 });
  });

  it('pulls a box that is past the left or top edge back to the gap', () => {
    expect(clampToBounds({ x: -50, y: -10 }, box, container, gap)).toEqual({ x: 16, y: 16 });
  });

  it('stops a box at the gap from the right and bottom edges', () => {
    // 800 - 100 - 16 = 684, 500 - 48 - 16 = 436
    expect(clampToBounds({ x: 900, y: 900 }, box, container, gap)).toEqual({ x: 684, y: 436 });
  });

  it('allows the box to sit exactly on the gap boundary', () => {
    expect(clampToBounds({ x: 16, y: 436 }, box, container, gap)).toEqual({ x: 16, y: 436 });
  });

  it('lets the top-left gap win when the container is too small for both gaps', () => {
    expect(clampToBounds({ x: 300, y: 300 }, box, { width: 120, height: 60 }, gap)).toEqual({ x: 16, y: 16 });
  });

  it('supports a zero gap, so the box can touch the edges', () => {
    expect(clampToBounds({ x: -5, y: 999 }, box, container, 0)).toEqual({ x: 0, y: 452 });
  });
});
