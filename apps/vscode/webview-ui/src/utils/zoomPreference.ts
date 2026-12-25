// The Maximum zoom preference, shared by the VS Code webview and the Figma plugin.
//
// A percentage, as the zoom controls show it. 100 is the default and the least: the
// canvas draws at 100% when it opens and when a filter frames what is left, and
// the preference is for going closer than that, not for stopping short of it.

export const MAX_ZOOM_DEFAULT = 100;
export const MAX_ZOOM_MIN = 100;
export const MAX_ZOOM_MAX = 400;
export const MAX_ZOOM_STEP = 25;

/** A percentage brought inside the limits, to a whole number. Anything that is not a number is the default. */
export function clampMaxZoom(percent: unknown): number {
  const n = typeof percent === 'string' && percent.trim() !== '' ? Number(percent) : percent;
  if (typeof n !== 'number' || !Number.isFinite(n)) { return MAX_ZOOM_DEFAULT; }
  return Math.min(MAX_ZOOM_MAX, Math.max(MAX_ZOOM_MIN, Math.round(n)));
}

/** React Flow's `maxZoom`: 1 is 100%. */
export function maxZoomScale(percent: number): number {
  return clampMaxZoom(percent) / 100;
}
