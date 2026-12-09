import { describe, it, expect } from 'vitest';
import { columnAtX } from './columnLayout';

// VAR-31: a sideways drag re-tiers a token, but only once it has travelled
// past the snap distance — otherwise the ordinary vertical reorder, which
// wanders horizontally as the hand moves, would keep promoting things.

const COL_X = [0, 320, 640, 960];   // four columns at the default pitch
const MAX   = 3;
const SNAP  = 100;

const at = (x: number, homeX: number, snap = SNAP) =>
  columnAtX(x, homeX, COL_X, MAX, snap);

describe('columnAtX', () => {
  it('ignores a drag that has not travelled far enough', () => {
    expect(at(0, 0)).toBeUndefined();
    expect(at(60, 0)).toBeUndefined();
    expect(at(-99, 0)).toBeUndefined();
  });

  it('answers once the drag passes the snap distance', () => {
    expect(at(100, 0)).toBe(0);     // travelled, but still nearest its own column
    expect(at(280, 0)).toBe(1);     // nearest column 1
  });

  it('measures distance travelled, not absolute position', () => {
    // A card starting in column 2 nudged 40px is still in column 2, even
    // though 40px from the origin would be a long way for a column-0 card.
    expect(at(680, 640)).toBeUndefined();
    expect(at(760, 640)).toBe(2);   // past the distance, still nearest its own
    expect(at(940, 640)).toBe(3);
  });

  it('snaps to the nearest column, not merely the next one', () => {
    // Thrown from column 0 all the way past column 2.
    expect(at(900, 0)).toBe(3);
    expect(at(610, 0)).toBe(2);
  });

  it('works leftwards, for demotion', () => {
    expect(at(700, 960)).toBe(2);
    expect(at(20, 960)).toBe(0);
  });

  it('never answers with a column that does not exist', () => {
    expect(at(5000, 0)).toBe(MAX);
    expect(at(-5000, 960)).toBe(0);
  });

  it('honours a custom snap distance', () => {
    // A short distance makes promotion easy...
    expect(at(40, 0, 20)).toBe(0);
    expect(at(200, 0, 20)).toBe(1);
    // ...a long one keeps a whole column's worth of drag inside the lane.
    expect(at(280, 0, 400)).toBeUndefined();
  });

  it('falls back to the default pitch for a column with no stored offset', () => {
    // colX is short by one; the missing entry is derived rather than crashing.
    expect(columnAtX(1300, 0, [0, 320], 4, SNAP)).toBe(4);
  });
});
