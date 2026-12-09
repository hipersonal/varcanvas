// The order the token files load in, and how it is kept (VAR-127).
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { orderFilesBySources, scanSdConfig, type SdBuild } from '../src/lib/sdConfigScan';
import { normaliseFileOrder } from '../src/lib/sidecar';
import { keepSavedOrder } from '../src/lib/importGraph';

const ROOT = '/ws';
const build = (...source: string[]): SdBuild => ({ id: 'b', source, include: [] });

describe('orderFilesBySources', () => {
  const files = ['tokens/semantic/z.json', 'tokens/primitives/b.json', 'tokens/primitives/a.json', 'tokens/component/btn.json'];

  it('follows the order of the source globs, not the alphabet', () => {
    const { fileOrder, method } = orderFilesBySources(
      [build('/ws/tokens/primitives/**/*.json', '/ws/tokens/semantic/**/*.json', '/ws/tokens/component/**/*.json')], files, ROOT,
    );
    expect(fileOrder).toEqual([
      'tokens/primitives/a.json', 'tokens/primitives/b.json', 'tokens/semantic/z.json', 'tokens/component/btn.json',
    ]);
    expect(method).toBe('sd-config');
  });

  it('puts a later build\'s files after an earlier one\'s', () => {
    const { fileOrder } = orderFilesBySources(
      [build('/ws/tokens/primitives/*.json'), build('/ws/tokens/semantic/*.json')], files, ROOT,
    );
    expect(fileOrder.slice(0, 3)).toEqual(['tokens/primitives/a.json', 'tokens/primitives/b.json', 'tokens/semantic/z.json']);
  });

  it('lets a file keep the place its first glob gave it', () => {
    const { fileOrder } = orderFilesBySources(
      [build('/ws/tokens/semantic/z.json', '/ws/tokens/**/*.json')], files, ROOT,
    );
    expect(fileOrder[0]).toBe('tokens/semantic/z.json');
    expect(new Set(fileOrder).size).toBe(files.length);
  });

  it('puts files no glob matches last, and says it could not derive anything when none match', () => {
    const some = orderFilesBySources([build('/ws/tokens/primitives/*.json')], files, ROOT);
    expect(some.fileOrder.slice(2)).toEqual(['tokens/component/btn.json', 'tokens/semantic/z.json']);
    expect(some.method).toBe('sd-config');
    expect(orderFilesBySources([build('/elsewhere/*.json')], files, ROOT).method).toBe('unknown');
  });

  it('understands braces, ? and a single * that does not cross folders', () => {
    const one = (glob: string) => orderFilesBySources([build(glob)], ['a/x.json', 'a/b/y.json', 'a/c.css'], '/ws').fileOrder.slice(0, 1);
    expect(one('/ws/a/*.json')).toEqual(['a/x.json']);
    expect(orderFilesBySources([build('/ws/a/*.json')], ['a/x.json', 'a/b/y.json'], '/ws').fileOrder).toEqual(['a/x.json', 'a/b/y.json']);
    expect(one('/ws/a/{b/y,x}.json').length).toBe(1);
    expect(one('/ws/a/?.css')).toEqual(['a/c.css']);
  });

  it('reads the real design-system build: primitives, then semantic, then component, then the dark theme', () => {
    const repo = path.resolve(__dirname, '../../..');
    const configPath = path.join(repo, 'design-system', 'build-tokens.mjs');
    const builds = scanSdConfig(fs.readFileSync(configPath, 'utf8'), path.dirname(configPath));
    const all = [
      'design-system/tokens/themes/dark.json',
      'design-system/tokens/component/btn.json',
      'design-system/tokens/semantic/color.json',
      'design-system/tokens/primitives/seed.json',
    ];
    expect(orderFilesBySources(builds, all, repo).fileOrder).toEqual([
      'design-system/tokens/primitives/seed.json',
      'design-system/tokens/semantic/color.json',
      'design-system/tokens/component/btn.json',
      'design-system/tokens/themes/dark.json',
    ]);
  });
});

describe('normaliseFileOrder', () => {
  it('keeps relative paths in order, once each', () => {
    expect(normaliseFileOrder(['a.css', 'b/c.css', 'a.css'])).toEqual(['a.css', 'b/c.css']);
  });

  it('drops anything that is not a workspace-relative path', () => {
    expect(normaliseFileOrder(['ok.css', 1, null, '', '  ', '/etc/x.css', 'C:\\x.css', { a: 1 }])).toEqual(['ok.css']);
  });

  it('reads backslashes as folders', () => {
    expect(normaliseFileOrder(['tokens\\a.css'])).toEqual(['tokens/a.css']);
  });

  it('turns anything that is not a list into an empty one', () => {
    expect(normaliseFileOrder(undefined)).toEqual([]);
    expect(normaliseFileOrder('a.css')).toEqual([]);
  });
});

describe('keepSavedOrder', () => {
  const derivedUnknown = { fileOrder: ['a.css', 'b.css', 'c.css'], method: 'unknown' as const };

  it('lets the saved order stand when nothing could be derived and it lists the same files', () => {
    expect(keepSavedOrder(derivedUnknown, ['c.css', 'a.css', 'b.css']).fileOrder).toEqual(['c.css', 'a.css', 'b.css']);
  });

  it('lets a derived order win, so editing the chain reorders the columns', () => {
    const derived = { fileOrder: ['a.css', 'b.css'], method: 'import-graph' as const };
    expect(keepSavedOrder(derived, ['b.css', 'a.css'])).toBe(derived);
  });

  it('ignores a saved order for a different set of files', () => {
    expect(keepSavedOrder(derivedUnknown, ['a.css', 'b.css'])).toBe(derivedUnknown);
    expect(keepSavedOrder(derivedUnknown, ['a.css', 'b.css', 'gone.css'])).toBe(derivedUnknown);
  });
});
