// ── SPIKE01: order-preserving CSS write-back engine ─────────────────────────
//
// Pure text-manipulation functions — no vscode or fs dependencies; importable
// by tests and by the extension host.
//
// Design principles:
//
// 1. FILE ORDER IS THE EXPLICIT ORDER. The scanner returns declarations in
//    file order; the webview's 'explicit' sort mode mirrors it. Reordering in
//    the UI writes the new order back by physically permuting declaration
//    lines ("copy-paste on the file").
//
// 2. SLOT PERMUTATION, NOT BLOCK REWRITE. permuteDecls keeps the *positions*
//    (line slots) that a set of declarations occupies and permutes their
//    *contents*. Comments, blank lines, and unrelated declarations between
//    them are never displaced, so diffs read as literal cut-paste of the
//    moved lines.
//
// 3. ARRAY OPS ARE BATCHES OF EXACT-NAME OPS. Renaming the array
//    --shade-neutral → --shade-gray is planned as a list of exact renames
//    (--shade-neutral-50 → --shade-gray-50, …) derived from the scanned
//    member list. Prefix substring collisions (--shade-neutral-alt-50) are
//    structurally impossible.

import { normalizeScope } from './cssScope';

// ── Scanner ─────────────────────────────────────────────────────────────────

/** One custom-property declaration, with its physical location. */
export interface ScannedDecl {
  name: string;         // --token-name
  value: string;        // raw value, trimmed, without trailing ;
  selector: string;     // innermost selector text, e.g. ':root' or '[data-theme="dark"]'
  /**
   * Full nesting path — enclosing at-rules and selectors, outermost first,
   * e.g. `@media (prefers-color-scheme: dark) :root`. Distinguishes a `:root`
   * inside a dark-mode media query from the base `:root`, which `selector`
   * alone cannot; reordering groups on this.
   */
  scope: string;
  startLine: number;    // 0-based, inclusive — first line of the declaration
  endLine: number;      // 0-based, inclusive — line containing the terminating ;
}

const DECL_START_RE = /^\s*(--[\w-]+)\s*:/;

/**
 * Scan CSS text for custom-property declarations in file order.
 * Line-oriented: tracks the enclosing selector via brace counting and
 * supports values spanning multiple lines (until the terminating `;`).
 */
export function scanDecls(text: string): ScannedDecl[] {
  const lines = text.split('\n');
  const decls: ScannedDecl[] = [];

  const selectorStack: string[] = [];
  let pendingSelector = '';   // selector text accumulated since last `{`, `}` or `;`
  let inComment = false;      // inside a /* … */ block (may span lines)
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const m = inComment ? null : line.match(DECL_START_RE);

    if (m && selectorStack.length > 0) {
      // Found a declaration start — consume lines until terminating `;`
      const name = m[1];
      let end = i;
      let buf = line.slice(line.indexOf(':') + 1);
      while (!buf.includes(';') && end + 1 < lines.length) {
        end++;
        buf += '\n' + lines[end];
      }
      const value = buf.slice(0, buf.indexOf(';')).trim();
      decls.push({
        name,
        value,
        selector: normalizeScope(selectorStack[selectorStack.length - 1]),
        scope:    normalizeScope(selectorStack.join(' ')),
        startLine: i,
        endLine: end,
      });
      i = end + 1;
      continue;
    }

    // Selector / brace tracking (character-level, comment-aware)
    for (let c = 0; c < line.length; c++) {
      if (inComment) {
        if (line[c] === '*' && line[c + 1] === '/') { inComment = false; c++; }
        continue;
      }
      if (line[c] === '/' && line[c + 1] === '*') { inComment = true; c++; continue; }
      const ch = line[c];
      if (ch === '{') {
        selectorStack.push(pendingSelector.trim());
        pendingSelector = '';
      } else if (ch === '}' || ch === ';') {
        if (ch === '}') { selectorStack.pop(); }
        pendingSelector = '';
      } else {
        pendingSelector += ch;
      }
    }
    if (!inComment) { pendingSelector += ' '; }
    i++;
  }

  return decls;
}

/** File-order list of declared token names (the explicit order). */
export function declOrder(text: string): string[] {
  return scanDecls(text).map(d => d.name);
}

// ── Rename ──────────────────────────────────────────────────────────────────

/** A batch of exact old-name → new-name pairs. */
export type RenamePlan = Map<string, string>;

const STEP_RE = /^(\d{1,4}|xxxs|xxs|xs|sm|md|lg|xl|xxl|xxxl)$/;

/**
 * Plan an array rename: map every member of `oldPrefix` (exact-prefix token
 * plus every `oldPrefix-<step>` member found in `memberNames`) to its
 * `newPrefix` counterpart. Names that don't belong to the array are ignored.
 */
export function planArrayRename(
  memberNames: string[],
  oldPrefix: string,
  newPrefix: string,
): RenamePlan {
  const plan: RenamePlan = new Map();
  for (const name of memberNames) {
    if (name === oldPrefix) {
      plan.set(name, newPrefix);
    } else if (name.startsWith(oldPrefix + '-')) {
      const step = name.slice(oldPrefix.length + 1);
      if (STEP_RE.test(step)) {
        plan.set(name, `${newPrefix}-${step}`);
      }
    }
  }
  return plan;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Apply a rename plan to CSS text: rewrites declarations (`--old:` → `--new:`)
 * and every `var(--old)` reference. Exact-name matching — a plan entry for
 * --spacing never touches --spacing2 or --spacing-8.
 */
export function renameTokensInText(text: string, plan: RenamePlan): string {
  let out = text;
  for (const [oldName, newName] of plan) {
    const esc = escapeRe(oldName);
    out = out
      // declaration: name followed by optional space and colon, not a longer name
      .replace(new RegExp(`(^[ \\t]*)${esc}(?=\\s*:)`, 'gm'), `$1${newName}`)
      // reference: var(--old) or var(--old, fallback)
      .replace(new RegExp(`var\\(\\s*${esc}(?=\\s*[,)])`, 'g'), `var(${newName}`);
  }
  return out;
}

// ── Batch value update ──────────────────────────────────────────────────────

/**
 * Replace the values of many declarations in one pass, leaving everything else
 * byte-identical.
 *
 * Works off `scanDecls`' line ranges rather than a global regex so a token's
 * value can never be confused with a `var()` reference to it elsewhere, and so
 * multi-line values are replaced whole. Names absent from the text are skipped.
 *
 * Every declaration of a given name is updated by default, including one under
 * a second selector — regenerating a primitive whose name is also overridden
 * inside a `[data-theme="dark"]` block rewrites both. Pass `scope` to confine
 * the rewrite to a single selector, which is what editing one card's value
 * must do.
 */
export function setDeclValues(
  text: string,
  values: Map<string, string>,
  /**
   * When given, only declarations in this exact scope are rewritten (VAR-168).
   * A themed stylesheet declares one name twice; a value typed on the card is
   * a value for ONE of them, and writing both silently destroys the other.
   * Omit it to rewrite every declaration — what shade regeneration wants,
   * since it is regenerating the whole ramp in every theme at once.
   */
  scope?: string,
): string {
  const decls = scanDecls(text)
    .filter(d => values.has(d.name))
    .filter(d => scope === undefined || d.scope === scope);
  if (decls.length === 0) { return text; }

  const lines = text.split('\n');

  // Later declarations first, so earlier line indices stay valid as multi-line
  // values collapse to one line.
  for (const decl of [...decls].sort((a, b) => b.startLine - a.startLine)) {
    const newValue = values.get(decl.name)!;
    const first    = lines[decl.startLine];
    const colon    = first.indexOf(':');
    if (colon === -1) { continue; }

    const head = first.slice(0, colon + 1);
    // Preserve whatever followed the terminating `;` on the last line — a
    // trailing comment sits there and is not part of the value.
    const last = lines[decl.endLine];
    const tail = last.slice(last.indexOf(';') + 1);

    lines.splice(decl.startLine, decl.endLine - decl.startLine + 1, `${head} ${newValue};${tail}`);
  }

  return lines.join('\n');
}

// ── Reorder (slot permutation) ──────────────────────────────────────────────

/**
 * Physically reorder declarations to match `orderedNames`.
 *
 * The line slots occupied by the named declarations stay fixed; their
 * contents are permuted so that reading the file top-to-bottom yields
 * `orderedNames`. Content between the slots (comments, blank lines, other
 * declarations) is untouched.
 *
 * Names not present in the text are skipped. Declarations in the text but
 * not in `orderedNames` are left in place (they don't participate).
 *
 * Multi-line declarations are supported: the whole start..end chunk moves.
 *
 * SELECTOR-SCOPED. A permutation may only shuffle declarations that share an
 * enclosing selector: `--surface-app` declared under `:root` and again under
 * `[data-theme="dark"]` is two declarations of one token, and swapping chunks
 * across that boundary would move a value from the base theme into the dark
 * one (or back), silently changing what each theme resolves to. Each selector
 * is therefore permuted on its own, against the same requested order, so a
 * themed stylesheet reorders both of its blocks consistently instead of
 * bailing out or corrupting itself.
 */
export function permuteDecls(text: string, orderedNames: string[]): string {
  const decls = scanDecls(text);

  const bySelector = new Map<string, ScannedDecl[]>();
  for (const d of decls) {
    const group = bySelector.get(d.scope);
    if (group) { group.push(d); } else { bySelector.set(d.scope, [d]); }
  }

  const lines = text.split('\n');
  const replacements: Array<{ start: number; end: number; chunk: string[] }> = [];

  for (const group of bySelector.values()) {
    // The same name twice under one selector (two `:root` blocks in a file)
    // makes "the slot for --x" ambiguous — leave that selector alone rather
    // than guess which declaration the caller meant.
    const names = new Set(group.map(d => d.name));
    if (names.size !== group.length) { continue; }

    // Participants: names declared under this selector, in requested order
    const targets = orderedNames.filter(n => names.has(n));
    if (targets.length < 2) { continue; }

    // Slots: the participating declarations in *file* order
    const slots = group
      .filter(d => targets.includes(d.name))
      .sort((a, b) => a.startLine - b.startLine);

    // Extract each participant's text chunk (re-indented to its target slot's indent)
    const chunkOf = new Map<string, string[]>();
    for (const d of slots) {
      chunkOf.set(d.name, lines.slice(d.startLine, d.endLine + 1));
    }

    // Rebuild: walk slots in file order, emit the chunk of the i-th requested name
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const incomingName = targets[i];
      if (slot.name === incomingName) { continue; }
      const chunk = chunkOf.get(incomingName)!;
      // Preserve the slot's leading indentation on the chunk's first line
      const slotIndent = (lines[slot.startLine].match(/^[ \t]*/) ?? [''])[0];
      const reindented = chunk.map((l, j) =>
        j === 0 ? slotIndent + l.trimStart() : l,
      );
      replacements.push({ start: slot.startLine, end: slot.endLine, chunk: reindented });
    }
  }

  if (replacements.length === 0) { return text; }

  // Work back-to-front so earlier line indices stay valid. Slots never overlap
  // (a declaration belongs to exactly one selector), so groups can't collide.
  replacements.sort((a, b) => b.start - a.start);
  for (const r of replacements) {
    lines.splice(r.start, r.end - r.start + 1, ...r.chunk);
  }

  return lines.join('\n');
}

/**
 * Move a whole array (all members of `prefix`, in their current relative
 * order) so the block sits before/after another array's block. Both arrays
 * must live in the same text. Implemented as a permutation of the union.
 */
export function moveArray(
  text: string,
  movingPrefix: string,
  anchorPrefix: string,
  side: 'before' | 'after',
): string {
  const decls = scanDecls(text);
  const isMember = (name: string, prefix: string) =>
    name === prefix || (name.startsWith(prefix + '-') && STEP_RE.test(name.slice(prefix.length + 1)));

  const moving = decls.filter(d => isMember(d.name, movingPrefix)).map(d => d.name);
  const anchor = decls.filter(d => isMember(d.name, anchorPrefix)).map(d => d.name);
  if (moving.length === 0 || anchor.length === 0) { return text; }

  const order = side === 'before' ? [...moving, ...anchor] : [...anchor, ...moving];
  return permuteDecls(text, order);
}

// ── Insert / remove ─────────────────────────────────────────────────────────

export interface NewDecl {
  name: string;
  value: string;
}

/**
 * Insert declarations immediately after `anchorName`'s declaration (same
 * selector, same indentation). If `anchorName` is undefined, appends at the
 * end of the first block matching `selector` (default ':root').
 */
export function insertDecls(
  text: string,
  decls: NewDecl[],
  opts: { anchorName?: string; selector?: string } = {},
): string {
  if (decls.length === 0) { return text; }
  const lines = text.split('\n');
  const scanned = scanDecls(text);

  if (opts.anchorName) {
    const anchor = scanned.find(d => d.name === opts.anchorName);
    if (anchor) {
      const indent = (lines[anchor.startLine].match(/^[ \t]*/) ?? [''])[0];
      const newLines = decls.map(d => `${indent}${d.name}: ${d.value};`);
      lines.splice(anchor.endLine + 1, 0, ...newLines);
      return lines.join('\n');
    }
  }

  // Fallback: end of the requested selector block
  const selector = opts.selector ?? ':root';
  const inBlock = scanned.filter(d => d.selector === selector);
  if (inBlock.length > 0) {
    const last = inBlock[inBlock.length - 1];
    const indent = (lines[last.startLine].match(/^[ \t]*/) ?? [''])[0];
    const newLines = decls.map(d => `${indent}${d.name}: ${d.value};`);
    lines.splice(last.endLine + 1, 0, ...newLines);
    return lines.join('\n');
  }

  // Block exists but is empty, or doesn't exist: find `selector {` line
  const selRe = new RegExp(`^\\s*${escapeRe(selector)}\\s*\\{`);
  const selLine = lines.findIndex(l => selRe.test(l));
  if (selLine >= 0) {
    const newLines = decls.map(d => `  ${d.name}: ${d.value};`);
    lines.splice(selLine + 1, 0, ...newLines);
    return lines.join('\n');
  }

  // No block at all — append one
  const block = [`${selector} {`, ...decls.map(d => `  ${d.name}: ${d.value};`), '}'];
  const sep = text.endsWith('\n') || text === '' ? '' : '\n';
  return text + sep + block.join('\n') + '\n';
}

/** Remove the named declarations (their full start..end line ranges). */
export function removeDecls(text: string, names: string[]): string {
  const nameSet = new Set(names);
  const scanned = scanDecls(text).filter(d => nameSet.has(d.name));
  if (scanned.length === 0) { return text; }
  const lines = text.split('\n');
  for (const d of scanned.sort((a, b) => b.startLine - a.startLine)) {
    lines.splice(d.startLine, d.endLine - d.startLine + 1);
  }
  return lines.join('\n');
}

// ── Move (VAR-170) ──────────────────────────────────────────────────────────
//
// A move is cut and paste on the files: the declaration's own lines leave one
// place and arrive in another, byte for byte. `takeDecls` cuts, `placeDecls`
// pastes at an address — a neighbour in the target block — so a value, a trailing
// comment or a multi-line layout is never re-rendered on the way.

/** A declaration to move, identified the way the scanner sees it: by name and by the scope it is declared in. */
export interface MoveDecl { name: string; scope: string }

/** A cut declaration: its exact lines, and the indentation they had. */
export interface TakenDecl extends MoveDecl { indent: string; lines: string[] }

/**
 * Cut the named declarations out of `text`, in the order asked. A name that is not
 * declared in that scope is skipped (the caller finds it missing by comparing).
 */
export function takeDecls(text: string, picks: readonly MoveDecl[]): { text: string; taken: TakenDecl[] } {
  const lines = text.split('\n');
  const scanned = scanDecls(text);
  const found: Array<{ pick: MoveDecl; decl: ScannedDecl }> = [];
  for (const pick of picks) {
    const decl = scanned.find(d => d.name === pick.name && d.scope === pick.scope);
    if (decl) { found.push({ pick, decl }); }
  }
  const taken: TakenDecl[] = found.map(({ pick, decl }) => ({
    ...pick,
    indent: (lines[decl.startLine].match(/^[ \t]*/) ?? [''])[0],
    lines: lines.slice(decl.startLine, decl.endLine + 1),
  }));
  for (const { decl } of [...found].sort((a, b) => b.decl.startLine - a.decl.startLine)) {
    lines.splice(decl.startLine, decl.endLine - decl.startLine + 1);
  }
  return { text: lines.join('\n'), taken };
}

/** Where a cut declaration lands: next to a neighbour in the block of `scope`, or at its end. */
export interface PlaceAt { scope: string; after?: string; before?: string }

/**
 * Paste cut declarations into `text`, after the `after` neighbour or before the
 * `before` one (the first that is in the block), else at the end of the block.
 * Indentation follows the neighbour. Returns `null` when the file has no block for
 * `scope` and one cannot be made (a nested at-rule scope), so nothing is guessed.
 */
export function placeDecls(text: string, taken: readonly TakenDecl[], at: PlaceAt): string | null {
  if (taken.length === 0) { return text; }
  const lines = text.split('\n');
  const block = scanDecls(text).filter(d => d.scope === at.scope);

  const reindent = (decl: TakenDecl, indent: string): string[] =>
    decl.lines.map(l => (l.startsWith(decl.indent) ? indent + l.slice(decl.indent.length) : l));
  const indentOf = (d: ScannedDecl) => (lines[d.startLine].match(/^[ \t]*/) ?? [''])[0];

  const after  = at.after  ? block.find(d => d.name === at.after)  : undefined;
  const before = at.before ? block.find(d => d.name === at.before) : undefined;

  if (after || before || block.length > 0) {
    const anchor = after ?? before ?? block[block.length - 1];
    const indent = indentOf(anchor);
    const index  = after ? after.endLine + 1 : before ? before.startLine : anchor.endLine + 1;
    lines.splice(index, 0, ...taken.flatMap(d => reindent(d, indent)));
    return lines.join('\n');
  }

  // The block is empty or missing. A plain selector can be made; a nested scope cannot.
  const selRe = new RegExp(`^\\s*${escapeRe(at.scope)}\\s*\\{`);
  const selLine = lines.findIndex(l => selRe.test(l));
  if (selLine >= 0) {
    lines.splice(selLine + 1, 0, ...taken.flatMap(d => reindent(d, '  ')));
    return lines.join('\n');
  }
  if (/\s/.test(at.scope)) { return null; }
  const body = taken.flatMap(d => reindent(d, '  '));
  const sep = text.endsWith('\n') || text === '' ? '' : '\n';
  return `${text}${sep}${at.scope} {\n${body.join('\n')}\n}\n`;
}

/**
 * A new set at the end of `:root`, under a comment naming it. With `comments` off (stealth mode) it is
 * the declarations alone.
 */
export function insertSet(text: string, label: string, decls: NewDecl[], opts: { comments: boolean }): string {
  const inserted = insertDecls(text, decls, { selector: ':root' });
  if (!opts.comments || decls.length === 0) { return inserted; }
  // insertDecls appended the block; the comment goes above its first declaration.
  const first = `  ${decls[0].name}:`;
  return inserted.replace(first, () => `\n  /* ── ${label} — generated by var(anvas ── */\n${first}`);
}

// ── Scaffold ────────────────────────────────────────────────────────────────

export interface ScaffoldSeed {
  name: string;   // token name without '--', e.g. 'seed-primary'
  value: string;
}

/**
 * Generate a fresh design-system stylesheet from scratch.
 * Produces a `:root` block with the given seeds plus an empty dark-theme
 * block, matching the structure var(anvas's parser expects. With `comments`
 * off (stealth mode) it has no banner.
 */
export function scaffoldStylesheet(systemName: string, seeds: ScaffoldSeed[], opts: { comments: boolean } = { comments: true }): string {
  const header = !opts.comments ? [] : [
    `/* ── ${systemName} — design tokens ─────────────────────────────`,
    `   Created by var(anvas. Token order in this file is the explicit`,
    `   display order; var(anvas rewrites it when you reorder tokens. */`,
    '',
  ];

  const rootLines = seeds.map(s => `  --${s.name}: ${s.value};`);

  return [
    ...header,
    ':root {',
    ...rootLines,
    '}',
    '',
    '[data-theme="dark"] {',
    '}',
    '',
  ].join('\n');
}
