import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateManifest } from '../build/manifest.mjs';
import { COMMANDS } from '../src/shared/protocol';

const real = JSON.parse(readFileSync(resolve(process.cwd(), 'manifest.json'), 'utf8'));

describe('validateManifest', () => {
  it('accepts the manifest this plugin ships', () => {
    expect(validateManifest(real)).toEqual([]);
  });

  it('asks for what a Community plugin must declare', () => {
    const { documentAccess: _d, networkAccess: _n, ...rest } = real;
    const errors = validateManifest(rest).join('\n');
    expect(errors).toMatch(/documentAccess/);
    expect(errors).toMatch(/networkAccess/);
  });

  it('wants a stated reason for any network access', () => {
    const open = { ...real, networkAccess: { allowedDomains: ['https://api.example.com'] } };
    expect(validateManifest(open).join('\n')).toMatch(/reasoning/);
    expect(validateManifest({ ...open, networkAccess: { ...open.networkAccess, reasoning: 'Sync tokens' } })).toEqual([]);
  });

  it('rejects proposed APIs, which cannot be published', () => {
    expect(validateManifest({ ...real, enableProposedApi: true }).join('\n')).toMatch(/enableProposedApi/);
  });

  it('wants one .html UI and one .js main', () => {
    const errors = validateManifest({ ...real, main: 'code.ts', ui: { main: 'a.html' } }).join('\n');
    expect(errors).toMatch(/main must/);
    expect(errors).toMatch(/ui must/);
  });

  it('lists the commands the main thread answers to', () => {
    expect(real.menu.map((i: { command: string }) => i.command)).toEqual([COMMANDS.open, COMMANDS.resetSize]);
  });

  it('wants each menu entry to have a name and its own command', () => {
    expect(validateManifest({ ...real, menu: [{ name: 'Open' }] }).join('\n')).toMatch(/name and a command/);
    expect(validateManifest({ ...real, menu: [{ name: 'A', command: 'x' }, { name: 'B', command: 'x' }] }).join('\n')).toMatch(/unique/);
  });

  it('checks the files exist when given the folder they should be in', () => {
    expect(validateManifest(real, '/nonexistent').join('\n')).toMatch(/code\.js is not in/);
  });
});
