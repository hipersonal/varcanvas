// Builds the .vsix from a staging directory.
//
// Why not run `vsce package` in place: this package lives in an npm-workspaces monorepo, so its
// dependencies are hoisted to <repo>/node_modules. vsce finds dependencies with `npm list`, which
// reports the repo root as a dependency and makes vsce try to ship the whole repo
// ("invalid relative path: extension/../../varcanvas.meta.json").
//
// Instead we copy the extension and its production dependency closure into a temporary directory
// outside the workspace and package that. Run `npm run compile` and `npm run build-webview` first
// (the `package` script does).

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
// No version in the file name: the install scripts always find the same file, and the version
// is inside it (VS Code reads it from the manifest, and replaces an older install with it).
const vsixPath = path.join(pkgDir, `${pkg.name}.vsix`);

for (const required of ['out/extension.js', 'out/webview/index.js']) {
  if (!existsSync(path.join(pkgDir, required))) {
    throw new Error(`${required} is missing — run \`npm run compile\` and \`npm run build-webview\` first.`);
  }
}

// `npm ls` prints absolute paths: the workspace root first, then every production dependency.
const listed = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], {
  cwd: pkgDir,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
}).split('\n').filter(Boolean);
const repoRoot = listed[0];
const dependencies = listed.slice(1).filter((dir) => {
  // Skip workspace packages linked into node_modules (e.g. node_modules/varcanvas -> apps/vscode).
  return dir.includes(`${path.sep}node_modules${path.sep}`) && !lstatSync(dir).isSymbolicLink();
});

const stage = mkdtempSync(path.join(tmpdir(), 'varcanvas-vsix-'));
try {
  // vsce would otherwise run `vscode:prepublish` (tsc) here, where there is no source.
  const { scripts: _scripts, devDependencies: _devDependencies, ...manifest } = pkg;
  writeFileSync(path.join(stage, 'package.json'), JSON.stringify(manifest, null, 2));

  cpSync(path.join(pkgDir, 'out'), path.join(stage, 'out'), { recursive: true });
  cpSync(path.join(pkgDir, '.vscodeignore'), path.join(stage, '.vscodeignore'));
  for (const file of ['LICENSE.txt', 'README.md', 'CHANGELOG.md', 'icon.png']) {
    const source = [path.join(pkgDir, file), path.join(repoRoot, file)].find(existsSync);
    if (!source) throw new Error(`${file} is missing: the Marketplace page needs it.`);
    cpSync(source, path.join(stage, file));
  }

  for (const dir of dependencies) {
    const dest = path.join(stage, path.relative(repoRoot, dir));
    mkdirSync(path.dirname(dest), { recursive: true });
    cpSync(dir, dest, { recursive: true });
  }

  rmSync(vsixPath, { force: true });
  execFileSync('npx', ['--no-install', 'vsce', 'package', '--out', vsixPath], {
    cwd: stage,
    stdio: 'inherit',
  });
  console.log(`\nPackaged ${path.relative(process.cwd(), vsixPath) || vsixPath} (version ${pkg.version})`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
