import { describe, it, expect } from 'vitest';
import * as path from 'path';
import { rootOf, toGlobPath, toWorkspaceRelative } from '../src/lib/paths';

describe('toGlobPath', () => {
  it('respells drive and network paths with forward slashes', () => {
    expect(toGlobPath('D:\\ws\\tokens\\*.json')).toBe('D:/ws/tokens/*.json');
    expect(toGlobPath('\\\\server\\share\\a.json')).toBe('//server/share/a.json');
  });

  it('leaves a posix glob with an escape alone', () => {
    expect(toGlobPath('/ws/\\(old\\)/*.json')).toBe('/ws/\\(old\\)/*.json');
  });
});

describe('rootOf', () => {
  it('reads posix, drive and network roots, and none on a relative path', () => {
    expect(['/a', 'C:/a', '//server/share/a', 'a/b'].map(rootOf)).toEqual(['/', 'C:/', '//server/share/', '']);
  });
});

describe('toWorkspaceRelative on Windows', () => {
  const rel = (file: string) => toWorkspaceRelative(file, 'D:\\ws', path.win32);

  it('gives forward slashes', () => {
    expect(rel('D:\\ws\\tokens\\a.json')).toBe('tokens/a.json');
  });

  it('reads the //?/ spelling that Style Dictionary hands back', () => {
    expect(rel('//?/D:/ws/tokens/a.json')).toBe('tokens/a.json');
  });

  it('keeps a file outside the workspace absolute', () => {
    expect(rel('D:\\other\\a.json')).toBe('D:/other/a.json');
    expect(rel('E:\\a.json')).toBe('E:/a.json');
  });
});
