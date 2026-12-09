// The UI's end of the protocol. Figma delivers messages as
// `{ pluginMessage }` on `window` and takes them back through
// `parent.postMessage`; outside Figma (`npm run dev:ui`) there is no parent, so
// sending does nothing and the canvas still renders.

import { isMainMessage, type MainMessage, type UiMessage } from '../shared/protocol';

export const insideFigma = (): boolean => typeof window !== 'undefined' && window.parent !== window;

export function sendToMain(message: UiMessage): void {
  if (insideFigma()) { window.parent.postMessage({ pluginMessage: message }, '*'); }
}

/** Subscribe to the main thread. Returns the unsubscribe function. */
export function onMainMessage(handler: (message: MainMessage) => void): () => void {
  const listener = (e: MessageEvent) => {
    const message = (e.data as { pluginMessage?: unknown } | null)?.pluginMessage;
    if (isMainMessage(message)) { handler(message); }
  };
  window.addEventListener('message', listener);
  return () => window.removeEventListener('message', listener);
}
