// The plugin manifest, checked against what a Community listing needs.
//
// Figma reads `manifest.json` when the plugin is imported or published, and
// rejects or flags the ones that ask for more than they use. The rules here are
// the ones this plugin commits to; add to them rather than relax them.

import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** @returns {string[]} what is wrong with it; empty when it is fine. */
export function validateManifest(m, dir) {
  const errors = [];
  const need = (cond, msg) => { if (!cond) { errors.push(msg); } };

  need(typeof m.name === 'string' && m.name.trim() !== '', 'name is required');
  need(typeof m.api === 'string', 'api is required');
  need(typeof m.main === 'string' && m.main.endsWith('.js'), 'main must name a .js file');
  need(typeof m.ui === 'string' && m.ui.endsWith('.html'), 'ui must name a single .html file (a plugin UI cannot load siblings)');
  need(Array.isArray(m.editorType) && m.editorType.length > 0 && m.editorType.every(t => ['figma', 'figjam', 'dev', 'slides'].includes(t)),
    'editorType must list the editors the plugin runs in');
  need(m.documentAccess === 'dynamic-page', 'documentAccess must be "dynamic-page" (required for new plugins)');

  // Community: network access is declared, and this plugin asks for none. Any
  // other value needs a stated reason the reviewers can read.
  const net = m.networkAccess;
  need(net && Array.isArray(net.allowedDomains), 'networkAccess.allowedDomains must be declared');
  if (net && Array.isArray(net.allowedDomains) && !(net.allowedDomains.length === 1 && net.allowedDomains[0] === 'none')) {
    need(typeof net.reasoning === 'string' && net.reasoning.trim() !== '', 'networkAccess.reasoning is required when any domain is allowed');
  }
  need(!m.enableProposedApi, 'enableProposedApi must not be set: proposed APIs cannot be published');
  need(Array.isArray(m.permissions ?? []), 'permissions must be a list');

  // Menu entries reach the main thread as `figma.command`, so each needs a name and a command of its own.
  const menu = m.menu ?? [];
  need(Array.isArray(menu), 'menu must be a list');
  if (Array.isArray(menu)) {
    need(menu.every(i => typeof i?.name === 'string' && i.name.trim() !== '' && typeof i?.command === 'string' && i.command !== ''),
      'every menu entry needs a name and a command');
    need(new Set(menu.map(i => i?.command)).size === menu.length, 'menu commands must be unique');
  }

  if (dir) {
    if (typeof m.main === 'string') { need(existsSync(join(dir, m.main)), `${m.main} is not in ${dir}`); }
    if (typeof m.ui === 'string')   { need(existsSync(join(dir, m.ui)),   `${m.ui} is not in ${dir}`); }
  }
  return errors;
}
