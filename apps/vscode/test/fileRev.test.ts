import { describe, it, expect } from 'vitest';
import { fileRevsOf, staleFiles } from '../src/lib/fileRev';
import type { TokenEntry } from '../src/tokenParser';

const t = (name: string, rawValue: string, file = 'a.css', declIndex = 0, extra: Partial<TokenEntry> = {}): TokenEntry =>
  ({ name, rawValue, refs: [], file, level: 0, declIndex, selector: ':root', ...extra });

describe('fileRevsOf', () => {
  const base = [t('--a', '1', 'a.css', 0), t('--b', '2', 'a.css', 1), t('--c', '3', 'b.css', 0)];

  it('gives one fingerprint per file that holds a token', () => {
    expect(Object.keys(fileRevsOf(base)).sort()).toEqual(['a.css', 'b.css']);
  });

  it('is the same for the same tokens, whatever order they arrive in', () => {
    expect(fileRevsOf([...base].reverse())).toEqual(fileRevsOf(base));
  });

  it('changes for the file that changed, and only that one', () => {
    const before = fileRevsOf(base);
    const edited = fileRevsOf([t('--a', '1', 'a.css', 0), t('--b', '22', 'a.css', 1), t('--c', '3', 'b.css', 0)]);
    expect(edited['a.css']).not.toBe(before['a.css']);
    expect(edited['b.css']).toBe(before['b.css']);
  });

  it('changes when a token moves within its file, or is added or removed', () => {
    const before = fileRevsOf(base)['a.css'];
    expect(fileRevsOf([t('--a', '1', 'a.css', 1), t('--b', '2', 'a.css', 0), base[2]])['a.css']).not.toBe(before);
    expect(fileRevsOf([base[0], base[2]])['a.css']).not.toBe(before);
  });

  it('follows the JSON source file in a JSON project', () => {
    const json = { ...t('--x', '1', 'compiled.css'), jsonFile: 'tokens/x.json' };
    expect(Object.keys(fileRevsOf([json]))).toEqual(['tokens/x.json']);
  });
});

describe('staleFiles', () => {
  const now = { 'a.css': 'x1', 'b.css': 'y1' };
  it('is empty while every file the drop depends on is what the canvas saw', () => {
    expect(staleFiles({ 'a.css': 'x1', 'b.css': 'y1' }, now, ['a.css', 'b.css'])).toEqual([]);
  });
  it('names the files that changed since, and ignores the ones the drop does not touch', () => {
    expect(staleFiles({ 'a.css': 'x0', 'b.css': 'y1' }, now, ['a.css'])).toEqual(['a.css']);
    expect(staleFiles({ 'a.css': 'x0', 'b.css': 'y1' }, now, ['b.css'])).toEqual([]);
  });
  it('counts a file the canvas sent nothing for, or that is gone, as changed', () => {
    expect(staleFiles({}, now, ['a.css'])).toEqual(['a.css']);
    expect(staleFiles({ 'c.css': 'z' }, now, ['c.css'])).toEqual(['c.css']);
  });
});
