import '@testing-library/jest-dom';

// ── jsdom gaps React Flow depends on ───────────────────────────────────────
//
// @xyflow/react measures nodes on mount and reads the pane's transform, using
// browser APIs jsdom does not implement. Without these, rendering ANY node
// component in a test throws before a single assertion runs. Each is only
// defined when missing, so a real implementation (or a per-test stub) wins.

if (!('ResizeObserver' in globalThis)) {
  class ResizeObserverStub {
    observe()    {}
    unobserve()  {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

if (!('DOMMatrixReadOnly' in globalThis)) {
  class DOMMatrixReadOnlyStub {
    m22 = 1;
    constructor(readonly transform?: string) {}
  }
  globalThis.DOMMatrixReadOnly = DOMMatrixReadOnlyStub as unknown as typeof DOMMatrixReadOnly;
}

// React Flow reads offset/client box metrics to place handles; jsdom reports 0
// for all of them, which is fine for assertions about structure but logs
// warnings unless the getters exist.
for (const prop of ['offsetHeight', 'offsetWidth'] as const) {
  if (!Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop)?.get) {
    Object.defineProperty(HTMLElement.prototype, prop, {
      configurable: true,
      get() { return prop === 'offsetHeight' ? 52 : 240; },
    });
  }
}
