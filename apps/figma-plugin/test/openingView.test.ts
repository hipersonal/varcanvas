import { describe, expect, it } from 'vitest';
import { OPEN_MARGIN, openingView } from '../src/ui/PluginCanvas';

// The Plugin Mockup frames draw the canvas at 100%, the first column a short gap from the corner.
describe('openingView', () => {
  it('opens at 100% with the top-left of the canvas a margin in from the corner', () => {
    const view = openingView([{ position: { x: 0, y: -40 } }, { position: { x: 320, y: 0 } }]);
    expect(view).toEqual({ x: OPEN_MARGIN, y: OPEN_MARGIN + 40, zoom: 1 });
  });

  it('ignores nodes drawn inside another', () => {
    expect(openingView([{ position: { x: 10, y: 10 } }, { position: { x: -500, y: -500 }, parentId: 'set' }]))
      .toEqual({ x: OPEN_MARGIN - 10, y: OPEN_MARGIN - 10, zoom: 1 });
  });

  it('opens at the margin when there is nothing to draw', () => {
    expect(openingView([])).toEqual({ x: OPEN_MARGIN, y: OPEN_MARGIN, zoom: 1 });
  });
});
