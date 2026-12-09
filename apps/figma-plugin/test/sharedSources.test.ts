import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALIASES, FONTS_DIR, SHARED } from '../build/shared-sources.mjs';

const root = process.cwd(); // `npm test` runs from the plugin folder
const read = (f: string) => readFileSync(resolve(root, f), 'utf8');
const stripComments = (s: string) => s.replace(/^\s*\/\/.*$/gm, '');
const tsconfig = JSON.parse(stripComments(read('tsconfig.json')));
const paths: Record<string, string[]> = tsconfig.compilerOptions.paths;

describe('the shared code the plugin compiles in', () => {
  it('exists where the build says it is', () => {
    for (const [name, dir] of Object.entries({ ...SHARED, fonts: FONTS_DIR })) {
      expect(existsSync(dir), `${name} -> ${dir}`).toBe(true);
    }
  });

  it('is described the same way to the type checker (tsconfig paths) as to the bundler', () => {
    for (const [name, dir] of Object.entries(SHARED)) {
      const target = paths[`${name}/*`]?.[0];
      expect(target, `tsconfig.json paths is missing ${name}/*`).toBeDefined();
      expect(resolve(root, target.replace(/\/\*$/, ''))).toBe(dir);
    }
    expect(resolve(root, paths['@/*'][0].replace(/\/\*$/, ''))).toBe(ALIASES['@']);
  });

  it('is scanned for Tailwind classes from the same folder', () => {
    const source = read('src/ui/index.css').match(/@source\s+"([^"]+)"/)?.[1];
    expect(source).toBeDefined();
    expect(resolve(root, 'src/ui', source!)).toBe(SHARED['@varcanvas/ui']);
  });

  it('never makes the plugin import a path into another app', () => {
    const offenders = ['src/ui/App.tsx', 'src/ui/PluginCanvas.tsx', 'src/ui/sampleGraph.ts', 'src/ui/main.tsx', 'src/main/index.ts']
      .filter(f => /from\s+['"](\.\.\/)+(vscode|packages|design-system)\b/.test(read(f)));
    expect(offenders).toEqual([]);
  });
});
