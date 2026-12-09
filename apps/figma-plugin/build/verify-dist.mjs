// Checks the compiled plugin in `dist/` the way a Community review would look
// at it: the manifest is valid, both files exist, the UI stands on its own, and
// nothing is huge. Exits non-zero on a problem so a release build fails.

import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findExternalReferences } from './html.mjs';
import { validateManifest } from './manifest.mjs';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const problems = [];

let manifest;
try { manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8')); }
catch { problems.push('dist/manifest.json is missing: run the build first'); }

if (manifest) {
  problems.push(...validateManifest(manifest, dist));
  try {
    const html = readFileSync(join(dist, manifest.ui), 'utf8');
    problems.push(...findExternalReferences(html).map(p => `${manifest.ui} loads something: ${p}`));
  } catch { /* already reported by validateManifest */ }
}

const kb = (file) => { try { return (statSync(join(dist, file)).size / 1024).toFixed(0) + ' KB'; } catch { return 'missing'; } };
if (manifest) { console.log(`  ${manifest.main}  ${kb(manifest.main)}\n  ${manifest.ui}  ${kb(manifest.ui)}`); }

if (problems.length > 0) {
  console.error(`\n✗ dist/ is not ready to publish:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log('✓ dist/ is self-contained and matches the manifest');
