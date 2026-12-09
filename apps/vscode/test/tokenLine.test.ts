// A token knows the line it is declared on, so the editor can open at it.
import { describe, it, expect } from 'vitest';
import { parseCssText } from '../src/lib/cssParse';
import { lineOfProperty } from '../src/lib/jsonEdit';
import type { TokenEntry } from '../src/tokenParser';

describe('declaration line', () => {
  it('CSS: records the 1-based line of each custom property', async () => {
    const map = new Map<string, TokenEntry>();
    await parseCssText(':root {\n  --a: 1px;\n\n  --b: var(--a);\n}\n', 'tokens.css', map);
    expect(map.get('--a')?.line).toBe(2);
    expect(map.get('--b')?.line).toBe(4);
  });

  it('CSS: a themed override keeps its own line in otherDecls', async () => {
    const map = new Map<string, TokenEntry>();
    await parseCssText(':root { --a: 1px; }\n[data-theme="dark"] {\n  --a: 2px;\n}\n', 'tokens.css', map);
    expect(map.get('--a')?.line).toBe(1);
    expect(map.get('--a')?.otherDecls?.[0].line).toBe(3);
  });

  it('JSON: finds the line of a token by its path', () => {
    const text = '{\n  "color": {\n    "red": { "$value": "#f00" },\n    "blue": { "$value": "#00f" }\n  }\n}\n';
    expect(lineOfProperty(text, ['color', 'blue'])).toBe(4);
    expect(lineOfProperty(text, ['color', 'nope'])).toBeUndefined();
  });
});
