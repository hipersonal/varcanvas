import { describe, it, expect } from 'vitest';
import { folderPath } from './filePath';

describe('folderPath (VAR-81)', () => {
  it('returns the workspace-relative folder, slash-prefixed', () => {
    expect(folderPath('design-system/tokens/primitives/color.json'))
      .toBe('/design-system/tokens/primitives');
  });

  it('returns / for a root-level file', () => {
    expect(folderPath('tokens.css')).toBe('/');
  });

  it('drops only the file name, keeping nested folders intact', () => {
    expect(folderPath('a/b/c/d.css')).toBe('/a/b/c');
  });
});
