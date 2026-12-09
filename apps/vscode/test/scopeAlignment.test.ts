import { describe, it, expect } from 'vitest';
import postcss from 'postcss';
import { declScope } from '../src/lib/cssScope';
import { scanDecls } from '../src/lib/writeback';

// The parser labels a row with declScope().key; the writer finds the line with
// scanDecls().scope. A value edit passes the first to the second, so if the two
// ever disagree the edit matches nothing and silently does nothing — worse than
// the over-broad write it replaced. This pins them together.
const SAMPLES = [
  ':root {\n  --a: 1px;\n}\n',
  '[data-theme="dark"] {\n  --a: 9px;\n}\n',
  '@media (prefers-color-scheme: dark) {\n  :root {\n    --a: 9px;\n  }\n}\n',
  '@media (min-width: 768px) {\n  :root {\n    --a: 2px;\n  }\n}\n',
  '@layer tokens {\n  :root {\n    --a: 3px;\n  }\n}\n',
  ':root,\nhtml {\n  --a: 4px;\n}\n',
  '@media\n  (min-width: 40em) {\n  :root {\n    --a: 5px;\n  }\n}\n',
];

describe('declScope().key matches scanDecls().scope', () => {
  for (const css of SAMPLES) {
    it(`agrees for ${JSON.stringify(css.split('\n')[0])}`, () => {
      const fromWriter = scanDecls(css).map(d => d.scope);
      const fromParser: string[] = [];
      postcss.parse(css).walkDecls(/^--/, d => { fromParser.push(declScope(d).key); });
      expect(fromParser).toEqual(fromWriter);
    });
  }
});

describe('known scanner limitation', () => {
  it('does not see a declaration sharing a line with its selector', () => {
    // scanDecls is line-oriented: DECL_START_RE anchors at the start of a
    // line, so `:root { --a: 1px; }` written on one line is invisible to the
    // whole write-back engine — reorder, rename and value edits all skip it.
    // Pre-existing, recorded here so the day it is fixed this test says so.
    expect(scanDecls(':root { --a: 1px; }\n')).toEqual([]);
    expect(scanDecls(':root {\n  --a: 1px;\n}\n')).toHaveLength(1);
  });
});
