// Vite plugins that finish the plugin bundle. Kept apart from the configs so
// the logic they call (html.mjs, manifest.mjs) can be tested on its own.

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { inlineHtml } from './html.mjs';
import { validateManifest } from './manifest.mjs';

/**
 * After the UI build: fold script and stylesheet into the HTML and write it as
 * the plugin's `ui.html`, then remove the intermediate folder.
 */
export function inlineUiPlugin({ stageDir, outFile }) {
  return {
    name: 'varcanvas:inline-ui',
    apply: 'build',
    closeBundle() {
      const htmlPath = join(stageDir, 'index.html');
      if (!existsSync(htmlPath)) { return; }
      const html = inlineHtml(readFileSync(htmlPath, 'utf8'), url => readFileSync(join(stageDir, url.replace(/^\.?\//, '')), 'utf8'));
      mkdirSync(resolve(outFile, '..'), { recursive: true });
      writeFileSync(outFile, html);
      rmSync(stageDir, { recursive: true, force: true });
    },
  };
}

/** After the main-thread build: validate the manifest and place it beside the code. */
export function manifestPlugin({ manifestPath, outDir }) {
  return {
    name: 'varcanvas:manifest',
    apply: 'build',
    closeBundle() {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      // Structure only: in `dev` the UI and main builds run side by side, so
      // ui.html may not exist yet. `verify-dist.mjs` checks the files afterwards.
      const errors = validateManifest(manifest);
      if (errors.length > 0) { throw new Error(`manifest.json:\n  - ${errors.join('\n  - ')}`); }
      copyFileSync(manifestPath, join(outDir, 'manifest.json'));
    },
  };
}
