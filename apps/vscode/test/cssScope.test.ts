import { describe, it, expect } from 'vitest';
import { declScope, type ScopeNode } from '../src/lib/cssScope';

/** Build a fake PostCSS ancestry, outermost first, and return a decl inside it. */
function declIn(...ancestors: ScopeNode[]): { parent?: unknown } {
  let parent: ScopeNode | undefined;
  for (const node of ancestors) {
    const linked: ScopeNode = { ...node, parent };
    parent = linked;
  }
  return { parent };
}

const rule   = (selector: string): ScopeNode => ({ type: 'rule', selector });
const atRule = (name: string, params: string): ScopeNode => ({ type: 'atrule', name, params });

describe('declScope — base', () => {
  it('treats :root as base', () => {
    const scope = declScope(declIn(rule(':root')));
    expect(scope.kind).toBe('base');
    expect(scope.isBase).toBe(true);
    expect(scope.key).toBe(':root');
  });

  it('accepts a grouped base selector', () => {
    expect(declScope(declIn(rule(':root, html'))).kind).toBe('base');
  });

  it('does not let @layer disqualify a base scope — it orders, it does not narrow', () => {
    const scope = declScope(declIn(atRule('layer', 'tokens'), rule(':root')));
    expect(scope.kind).toBe('base');
    expect(scope.layer).toBe('tokens');
    expect(scope.key).toBe('@layer tokens :root');
  });
});

describe('declScope — theme', () => {
  it('classifies a data-theme block as theme', () => {
    expect(declScope(declIn(rule('[data-theme="dark"]'))).kind).toBe('theme');
  });

  it('classifies prefers-color-scheme as theme, not conditional', () => {
    const scope = declScope(declIn(atRule('media', '(prefers-color-scheme: dark)'), rule(':root')));
    expect(scope.kind).toBe('theme');
    expect(scope.key).toBe('@media (prefers-color-scheme: dark) :root');
  });

  it('classifies forced-colors as theme — the whole palette is replaced', () => {
    expect(declScope(declIn(atRule('media', '(forced-colors: active)'), rule(':root'))).kind).toBe('theme');
  });

  it('classifies a theme class wrapper as theme', () => {
    expect(declScope(declIn(rule('.theme-brand'))).kind).toBe('theme');
    expect(declScope(declIn(rule('html.dark'))).kind).toBe('theme');
  });

  it('treats a mixed group as theme rather than base', () => {
    expect(declScope(declIn(rule(':root, [data-theme="dark"]'))).kind).toBe('theme');
  });
});

describe('declScope — conditional', () => {
  it('classifies a breakpoint as conditional, NOT theme (VAR-171)', () => {
    const scope = declScope(declIn(atRule('media', '(min-width: 768px)'), rule(':root')));
    expect(scope.kind).toBe('conditional');
    expect(scope.isBase).toBe(false);
  });

  it('classifies container queries, @supports and print as conditional', () => {
    expect(declScope(declIn(atRule('container', '(min-width: 40rem)'), rule(':root'))).kind).toBe('conditional');
    expect(declScope(declIn(atRule('supports', '(display: grid)'), rule(':root'))).kind).toBe('conditional');
    expect(declScope(declIn(atRule('media', 'print'), rule(':root'))).kind).toBe('conditional');
  });

  it('classifies state and context selectors as conditional', () => {
    expect(declScope(declIn(rule('.btn:hover'))).kind).toBe('conditional');
    expect(declScope(declIn(rule('[dir="rtl"]'))).kind).toBe('conditional');
    expect(declScope(declIn(rule('.card'))).kind).toBe('conditional');
  });

  it('reports a declaration outside any rule as conditional, never base', () => {
    const scope = declScope({});
    expect(scope.kind).toBe('conditional');
    expect(scope.key).toBe('');
  });
});

describe('declScope — layers', () => {
  it('takes the innermost layer when they nest', () => {
    const scope = declScope(declIn(atRule('layer', 'outer'), atRule('layer', 'inner'), rule(':root')));
    expect(scope.layer).toBe('inner');
  });

  it('records the layer on a themed scope too', () => {
    const scope = declScope(declIn(atRule('layer', 'tokens'), rule('[data-theme="dark"]')));
    expect(scope.kind).toBe('theme');
    expect(scope.layer).toBe('tokens');
  });

  it('leaves layer undefined when there is none', () => {
    expect(declScope(declIn(rule(':root'))).layer).toBeUndefined();
  });
});

describe('declScope — media conditions (VAR-202)', () => {
  it('records the breakpoint a declaration sits in', () => {
    const scope = declScope(declIn(atRule('media', '(min-width: 768px)'), rule(':root')));
    expect(scope.kind).toBe('conditional');
    expect(scope.media).toEqual(['(min-width: 768px)']);
  });

  it('lists nested media outermost first', () => {
    const scope = declScope(declIn(atRule('media', 'screen'), atRule('media', '(min-width: 600px)'), rule(':root')));
    expect(scope.media).toEqual(['screen', '(min-width: 600px)']);
  });

  it('leaves a theme-switching query to the theme, not the breakpoints', () => {
    const scope = declScope(declIn(atRule('media', '(prefers-color-scheme: dark)'), rule(':root')));
    expect(scope.kind).toBe('theme');
    expect(scope.media).toBeUndefined();
  });

  it('records no media for a plain base scope', () => {
    expect(declScope(declIn(rule(':root'))).media).toBeUndefined();
  });

  it('keeps a breakpoint and a theme side by side', () => {
    const scope = declScope(declIn(atRule('media', '(min-width: 768px)'), rule('[data-theme="dark"]')));
    expect(scope.theme).toBe('dark');
    expect(scope.media).toEqual(['(min-width: 768px)']);
  });
});
