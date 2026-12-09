export interface Point { x: number; y: number }
export interface Size  { width: number; height: number }

/**
 * Keep a box of size `box` inside `container`, at least `gap` px from every edge.
 * If the container is too small to leave the gap on both sides, the top-left gap wins.
 */
export function clampToBounds(pos: Point, box: Size, container: Size, gap: number): Point {
  const maxX = container.width  - box.width  - gap;
  const maxY = container.height - box.height - gap;
  return {
    x: Math.max(gap, Math.min(pos.x, maxX)),
    y: Math.max(gap, Math.min(pos.y, maxY)),
  };
}
