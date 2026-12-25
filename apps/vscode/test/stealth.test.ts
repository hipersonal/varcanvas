import { describe, expect, it } from 'vitest';
import { addIgnores, normaliseStealth, removeIgnores, stealthFields, stealthMessage } from '../src/lib/stealth';
import { splitSidecar } from '../src/lib/sidecar';

const META = 'varcanvas.meta.json', OLD = 'tokenflow.meta.json';

describe('addIgnores', () => {
  it('adds the file on a line of its own, whether or not the last line was ended', () => {
    expect(addIgnores('dist/\n', [META])).toEqual({ text: `dist/\n${META}\n`, added: [META] });
    expect(addIgnores('dist/', [META])).toEqual({ text: `dist/\n${META}\n`, added: [META] });
    expect(addIgnores('', [META, OLD])).toEqual({ text: `${META}\n${OLD}\n`, added: [META, OLD] });
  });

  it('adds nothing that is there already, however the person wrote it', () => {
    for (const line of [META, `/${META}`, `**/${META}`, `  ${META}  `]) {
      const text = `dist/\n${line}\n`;
      expect(addIgnores(text, [META])).toEqual({ text, added: [] });
    }
  });

  it('is not fooled by a comment or a rule that lets the file back in', () => {
    expect(addIgnores(`# ${META}\n!${META}\n`, [META]).added).toEqual([META]);
  });

  it('keeps Windows line ends', () => {
    expect(addIgnores('dist/\r\n', [META]).text).toBe(`dist/\r\n${META}\r\n`);
  });

  it('says nothing about itself in the file', () => {
    expect(addIgnores('', [META]).text).toBe(`${META}\n`);
  });
});

describe('removeIgnores', () => {
  it('puts the file back as it was', () => {
    for (const before of ['dist/\n', 'a\r\n\r\nb\r\n', '']) {
      const { text, added } = addIgnores(before, [META, OLD]);
      expect(removeIgnores(text, added)).toBe(before);
    }
  });

  it('leaves the lines it did not add', () => {
    expect(removeIgnores(`/${META}\n# ${META}\ndist/\n`, [META])).toBe(`/${META}\n# ${META}\ndist/\n`);
  });
});

describe('the state in the sidecar', () => {
  it('is read back as it was written, and is known to this build', () => {
    const state = { on: true, ignored: [META] };
    const { known, extra } = splitSidecar(stealthFields(state));
    expect(extra).toEqual({});
    expect(normaliseStealth(known)).toEqual(state);
  });

  it('is off, and leaves no key behind, by default', () => {
    expect(normaliseStealth({})).toEqual({ on: false, ignored: [] });
    expect(normaliseStealth({ stealthMode: 'yes', gitignoreAdded: 3 })).toEqual({ on: false, ignored: [] });
    expect(stealthFields({ on: false, ignored: [] })).toEqual({});
  });
});

describe('stealthMessage', () => {
  it('says what was done to .gitignore, and what to do about a file git already tracks', () => {
    expect(stealthMessage.on([META], false)).toBe(`Stealth mode is on. Added ${META} to .gitignore.`);
    expect(stealthMessage.on([], false)).toMatch(/already covers/);
    expect(stealthMessage.on([META], true)).toMatch(/save it yourself/);
    expect(stealthMessage.tracked([META])).toContain(`git rm --cached ${META}`);
  });
});
