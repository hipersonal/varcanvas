import { describe, it, expect } from 'vitest';
import { nextFileSelection, selectedFilesLabel } from './fileSelection';

const set = (...files: string[]) => new Set(files);

describe('nextFileSelection (VAR-78)', () => {
  it('selects only the clicked file on a plain click', () => {
    expect(nextFileSelection(set('a.css', 'b.css'), 'c.css', false)).toEqual(set('c.css'));
  });

  it('clears the filter when the only selected file is clicked again', () => {
    expect(nextFileSelection(set('a.css'), 'a.css', false)).toEqual(set());
  });

  it('narrows to one file when a plain click hits one of several', () => {
    expect(nextFileSelection(set('a.css', 'b.css'), 'a.css', false)).toEqual(set('a.css'));
  });

  it('adds and removes files on Ctrl/Cmd-click', () => {
    const added = nextFileSelection(set('a.css'), 'b.css', true);
    expect(added).toEqual(set('a.css', 'b.css'));
    expect(nextFileSelection(added, 'a.css', true)).toEqual(set('b.css'));
  });

  it('leaves the previous selection untouched', () => {
    const prev = set('a.css');
    nextFileSelection(prev, 'b.css', true);
    expect(prev).toEqual(set('a.css'));
  });
});

describe('selectedFilesLabel', () => {
  it('names one file, counts several, says nothing for none', () => {
    expect(selectedFilesLabel(set('tokens/semantic.css'))).toBe('semantic.css');
    expect(selectedFilesLabel(set('a.css', 'b.css'))).toBe('2 files selected');
    expect(selectedFilesLabel(set())).toBeUndefined();
  });
});
