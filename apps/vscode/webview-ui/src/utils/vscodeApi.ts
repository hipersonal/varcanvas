// The editor's webview API. `acquireVsCodeApi` may be called once per webview, so everything
// that talks to the host shares this one handle.

declare function acquireVsCodeApi(): { postMessage: (msg: unknown) => void };

/** False in the dev server in a browser, where there is no host and `postMessage` just logs. */
export const isVsCodeHost = typeof acquireVsCodeApi !== 'undefined';

export const vscode: { postMessage: (msg: unknown) => void } = isVsCodeHost
  ? acquireVsCodeApi()
  : { postMessage: (msg: unknown) => console.log('[vscode mock]', msg) };
