import { describe, expect, it } from 'vitest';
import { clampMaxZoom, maxZoomScale, MAX_ZOOM_DEFAULT, MAX_ZOOM_MAX, MAX_ZOOM_MIN } from './zoomPreference';

describe('clampMaxZoom', () => {
  it('defaults to 100%, which is also the least', () => {
    expect(MAX_ZOOM_DEFAULT).toBe(100);
    expect(MAX_ZOOM_MIN).toBe(MAX_ZOOM_DEFAULT);
  });

  it('keeps a value inside the limits, as a whole number', () => {
    expect(clampMaxZoom(250)).toBe(250);
    expect(clampMaxZoom(249.6)).toBe(250);
    expect(clampMaxZoom(10)).toBe(MAX_ZOOM_MIN);
    expect(clampMaxZoom(9999)).toBe(MAX_ZOOM_MAX);
  });

  it('reads what storage hands back, and falls to the default for anything else', () => {
    expect(clampMaxZoom('300')).toBe(300);
    for (const bad of [null, undefined, '', 'big', NaN, Infinity, {}]) { expect(clampMaxZoom(bad)).toBe(MAX_ZOOM_DEFAULT); }
  });
});

describe('maxZoomScale', () => {
  it('is the scale React Flow takes: 100% is 1', () => {
    expect(maxZoomScale(100)).toBe(1);
    expect(maxZoomScale(250)).toBe(2.5);
    expect(maxZoomScale(5)).toBe(1);
  });
});
