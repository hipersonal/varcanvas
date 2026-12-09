// Holding Space turns a left-drag into a pan.
//
// While it is held the canvas is only a surface to grab: the class below takes the
// pointer away from everything inside the flow (column resize rules, text fields,
// buttons, cards), so a press lands on the pane and pans, whatever the pointer was
// hovering. The one exception is typing: in a field, Space is a space.

import { isTypingTarget } from './pinKey';

/** Set on the flow while Space is held; graph.css makes the contents click-through. */
export const SPACE_PAN_CLASS = 'vc-space-pan';

/** Is this key event the pan key? Not while text is going into a field, and never with a modifier (Cmd-Space is the OS's). */
export function isSpacePanKey(e: Pick<KeyboardEvent, 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'target'>): boolean {
  return e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target);
}
