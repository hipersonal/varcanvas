import { describe, it, expect } from 'vitest';
import { placeTooltip } from './tooltipPosition';

const viewport = { width: 800, height: 600 };
const tip = { width: 120, height: 40 };
// A 16px icon in the middle of the screen.
const mid = { left: 392, top: 292, width: 16, height: 16 };

describe('placeTooltip', () => {
  it('centres on the anchor on each of the four sides', () => {
    expect(placeTooltip(mid, tip, 'top', viewport)).toMatchObject({ placement: 'top', left: 340, top: 244 });
    expect(placeTooltip(mid, tip, 'bottom', viewport)).toMatchObject({ placement: 'bottom', left: 340, top: 316 });
    expect(placeTooltip(mid, tip, 'left', viewport)).toMatchObject({ placement: 'left', left: 264, top: 280 });
    expect(placeTooltip(mid, tip, 'right', viewport)).toMatchObject({ placement: 'right', left: 416, top: 280 });
  });

  it('points the arrow at the anchor\'s centre', () => {
    expect(placeTooltip(mid, tip, 'top', viewport).arrow).toBe(60);
    expect(placeTooltip(mid, tip, 'right', viewport).arrow).toBe(20);
  });

  it('flips to the opposite side when there is no room', () => {
    const nearTop = { ...mid, top: 10 };
    expect(placeTooltip(nearTop, tip, 'top', viewport).placement).toBe('bottom');
    const nearLeft = { ...mid, left: 10 };
    expect(placeTooltip(nearLeft, tip, 'left', viewport).placement).toBe('right');
    const nearBottom = { ...mid, top: 580 };
    expect(placeTooltip(nearBottom, tip, 'bottom', viewport).placement).toBe('top');
    const nearRight = { ...mid, left: 780 };
    expect(placeTooltip(nearRight, tip, 'right', viewport).placement).toBe('left');
  });

  it('keeps it inside the viewport along the other axis, and the arrow on the anchor', () => {
    const corner = { left: 4, top: 292, width: 16, height: 16 };
    const p = placeTooltip(corner, tip, 'top', viewport);
    expect(p.left).toBe(8);
    expect(p.arrow).toBe(10);                       // 4 + 8 - 8 = 4, held off the corner
    const far = { left: 780, top: 292, width: 16, height: 16 };
    const q = placeTooltip(far, tip, 'top', viewport);
    expect(q.left + tip.width).toBe(792);
    expect(q.arrow).toBe(110);                       // held off the far corner
  });

  it('uses the side with more room when neither fits', () => {
    const tall = { width: 120, height: 400 };
    const a = { left: 392, top: 150, width: 16, height: 16 };
    expect(placeTooltip(a, tall, 'top', viewport).placement).toBe('bottom');
  });

  it('honours the gap and margin it is given', () => {
    expect(placeTooltip(mid, tip, 'top', viewport, { gap: 12 }).top).toBe(240);
    const close = { ...mid, top: 50 };
    expect(placeTooltip(close, tip, 'top', viewport).placement).toBe('bottom');
    expect(placeTooltip(close, tip, 'top', viewport, { margin: 0, gap: 4 }).placement).toBe('top');
  });
});
