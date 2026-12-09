// Text-level edits to DTCG JSON files.
//
// The write-back contract for JSON mode is stricter than for CSS: the JSON *is*
// the source of truth, so a diff has to read as the edit the user made and
// nothing else. Reserializing a parsed document (`JSON.stringify(doc, null, 2)`)
// technically produces correct JSON, but it also re-indents every line, drops
// comments, and turns a one-value change into a whole-file diff.
//
// So value changes, alias rewrites, key renames and deletions are done as byte
// splices against the original text — jsonc-parser gives the ranges, and
// everything outside them is left untouched. Reordering is the one operation
// that cannot be surgical, because it *is* a rewrite of the group's layout;
// that path falls back to src/lib/jsonWriteback.ts and reserializes.
//
// Pure: text in, text out. No fs, no vscode.

import * as jsonc from 'jsonc-parser';
import { inferDtcgType, isCompositeType } from './dtcgType';
import { reorderGroup, serializeDtcg, type JsonGroup } from './jsonWriteback';
import { fontToDtcg, parseFont } from './font';
import { normaliseRemapCategory, remapSpec, type RemapCategory } from './remap';
import { parseShadow, shadowToDtcg } from './shadow';
import type { TokenGraph } from '../tokenParser';

/** A single replacement in the source text. */
export interface Splice {
  offset: number;
  length: number;
  newText: string;
}

/** Apply splices back-to-front so earlier offsets stay valid. */
export function applySplices(text: string, splices: Splice[]): string {
  const ordered = [...splices].sort((a, b) => b.offset - a.offset);
  let out = text;
  for (const s of ordered) {
    out = out.slice(0, s.offset) + s.newText + out.slice(s.offset + s.length);
  }
  return out;
}

/** Indentation the file already uses, so inserted lines match their neighbours. */
export function detectFormatting(text: string): jsonc.FormattingOptions {
  const tabbed = /^\t+["{]/m.test(text);
  const spaced = /^( +)["{]/m.exec(text);
  return {
    tabSize: tabbed ? 1 : (spaced ? spaced[1].length : 2),
    insertSpaces: !tabbed,
    eol: text.includes('\r\n') ? '\r\n' : '\n',
  };
}

// ── Node lookup ────────────────────────────────────────────────────────────

function parse(text: string): jsonc.Node | undefined {
  try { return jsonc.parseTree(text); } catch { return undefined; }
}

/** The `"key": value` property node at `path`, or undefined. */
export function findPropertyNode(text: string, path: string[]): jsonc.Node | undefined {
  const root = parse(text);
  if (!root) { return undefined; }
  const valueNode = jsonc.findNodeAtLocation(root, path);
  return valueNode?.parent?.type === 'property' ? valueNode.parent : undefined;
}

/** Character offset of the `"key":` at `path`, or undefined when the path is not in the text. */
export function offsetOfProperty(text: string, path: string[]): number | undefined {
  return findPropertyNode(text, path)?.offset;
}

/** 1-based line of the `"key":` at `path`, or undefined when the path is not in the text. */
export function lineOfProperty(text: string, path: string[]): number | undefined {
  const offset = offsetOfProperty(text, path);
  if (offset === undefined) { return undefined; }
  let line = 1;
  for (let i = 0; i < offset; i++) { if (text.charCodeAt(i) === 10) { line++; } }
  return line;
}

/** Does a token exist at this path? */
export function hasToken(text: string, path: string[]): boolean {
  const root = parse(text);
  if (!root) { return false; }
  return jsonc.findNodeAtLocation(root, path) !== undefined;
}

// ── Value edits ────────────────────────────────────────────────────────────

/**
 * Replace a token's `$value` in place.
 *
 * Falls back to the SD-v3 `value` key when that is what the file actually uses,
 * rather than adding a second, contradictory key next to it.
 */
export function setTokenValue(text: string, tokenPath: string[], value: unknown): string {
  const root = parse(text);
  if (!root) { return text; }

  const tokenNode = jsonc.findNodeAtLocation(root, tokenPath);
  if (!tokenNode) { return text; }

  const valueKey = jsonc.findNodeAtLocation(root, [...tokenPath, '$value'])
    ? '$value'
    : (jsonc.findNodeAtLocation(root, [...tokenPath, 'value']) ? 'value' : '$value');

  const edits = jsonc.modify(text, [...tokenPath, valueKey], value, {
    formattingOptions: detectFormatting(text),
  });
  return jsonc.applyEdits(text, edits);
}

/** Set a token's own `$type`, which wins over any `$type` its group declares. */
export function setTokenType(text: string, tokenPath: string[], type: string): string {
  const root = parse(text);
  if (!root || !jsonc.findNodeAtLocation(root, tokenPath)) { return text; }
  const edits = jsonc.modify(text, [...tokenPath, '$type'], type, { formattingOptions: detectFormatting(text) });
  return jsonc.applyEdits(text, edits);
}

/**
 * Set or remove one of this app's own extension keys on a token —
 * `$extensions["net.lonko.varcanvas"][key]`. Undefined removes the key, and
 * an extension object left empty is removed with it.
 */
export function setTokenExtension(text: string, tokenPath: string[], key: string, value: unknown): string {
  const root = parse(text);
  if (!root || !jsonc.findNodeAtLocation(root, tokenPath)) { return text; }
  const nsPath = [...tokenPath, '$extensions', 'net.lonko.varcanvas'];
  const opts   = { formattingOptions: detectFormatting(text) };
  if (value !== undefined) {
    return jsonc.applyEdits(text, jsonc.modify(text, [...nsPath, key], value, opts));
  }
  if (!jsonc.findNodeAtLocation(root, [...nsPath, key])) { return text; }
  let out = jsonc.applyEdits(text, jsonc.modify(text, [...nsPath, key], undefined, opts));
  // Tidy up the containers the key leaves empty.
  for (const path of [nsPath, [...tokenPath, '$extensions']]) {
    const node = jsonc.findNodeAtLocation(parse(out)!, path);
    if (node?.type === 'object' && (node.children?.length ?? 0) === 0) {
      out = jsonc.applyEdits(out, jsonc.modify(out, path, undefined, opts));
    }
  }
  return out;
}

/**
 * Copy a token to a new key directly after it in the same group — the JSON
 * counterpart of writing the copy on the next line. The token's text is
 * copied verbatim ($type, $description, $extensions, layout), except a
 * `cssName` override, which would give the copy the original's CSS name.
 */
export function duplicateTokenAfter(text: string, tokenPath: string[], newKey: string): string {
  const prop = findPropertyNode(text, tokenPath);
  const valueNode = prop?.children?.[1];
  if (!prop || !valueNode) { return text; }
  const parentPath = tokenPath.slice(0, -1);
  if (findPropertyNode(text, [...parentPath, newKey]) || (parentPath.length === 0 && hasToken(text, [newKey]))) {
    return text;                                         // the key is taken; leave the file alone
  }

  const lineStart = text.lastIndexOf('\n', prop.offset) + 1;
  const indent    = /^[ \t]*/.exec(text.slice(lineStart, prop.offset))?.[0] ?? '';
  const body      = text.slice(valueNode.offset, valueNode.offset + valueNode.length);
  const end       = prop.offset + prop.length;
  const out = `${text.slice(0, end)},\n${indent}${JSON.stringify(newKey)}: ${body}${text.slice(end)}`;
  return setTokenExtension(out, [...parentPath, newKey], 'cssName', undefined);
}

/** Point a token at another token: `$value` becomes the DTCG alias `{a.b.c}`. */
export function setTokenAlias(text: string, tokenPath: string[], aliasPath: string[]): string {
  return setTokenValue(text, tokenPath, `{${aliasPath.join('.')}}`);
}

// ── Alias rewriting ────────────────────────────────────────────────────────

/** Every string-valued node in the document, with its byte range. */
function stringValueNodes(root: jsonc.Node, out: jsonc.Node[] = []): jsonc.Node[] {
  if (root.type === 'string' && root.parent?.type === 'property' && root.parent.children?.[1] === root) {
    out.push(root);
  }
  for (const child of root.children ?? []) { stringValueNodes(child, out); }
  return out;
}

/**
 * Rewrite `{oldPath...}` aliases to `{newPath...}` throughout a document.
 *
 * Matches on whole dot-segments so renaming `shade-neutral` can never bleed into
 * `shade-neutral-alt` — the same exact-prefix discipline the CSS engine's
 * `planArrayRename` enforces for `var()` references.
 */
export function rewriteAliases(text: string, oldPrefix: string, newPrefix: string): string {
  const root = parse(text);
  if (!root) { return text; }

  const splices: Splice[] = [];
  for (const node of stringValueNodes(root)) {
    const raw = text.slice(node.offset, node.offset + node.length);
    const updated = raw.replace(/\{([^{}]+)\}/g, (whole, refPath: string) => {
      const p = refPath.trim();
      if (p === oldPrefix)                { return `{${newPrefix}}`; }
      if (p.startsWith(`${oldPrefix}.`))  { return `{${newPrefix}${p.slice(oldPrefix.length)}}`; }
      return whole;
    });
    if (updated !== raw) {
      splices.push({ offset: node.offset, length: node.length, newText: updated });
    }
  }
  return applySplices(text, splices);
}

/** Replace one specific alias with a literal value — used to sever a connection. */
export function clearAlias(
  text: string,
  tokenPath: string[],
  aliasPath: string,
  replacement: string,
): string {
  const root = parse(text);
  if (!root) { return text; }
  const valueNode =
    jsonc.findNodeAtLocation(root, [...tokenPath, '$value']) ??
    jsonc.findNodeAtLocation(root, [...tokenPath, 'value']);
  if (!valueNode || valueNode.type !== 'string') { return text; }

  const raw = text.slice(valueNode.offset, valueNode.offset + valueNode.length);
  const updated = raw.replace(`{${aliasPath}}`, replacement);
  if (updated === raw) { return text; }
  return applySplices(text, [
    { offset: valueNode.offset, length: valueNode.length, newText: updated },
  ]);
}

// ── Key rename ─────────────────────────────────────────────────────────────

/**
 * Rename the key at `path` and repoint every alias that referred to it.
 *
 * Only the key's own quoted range is spliced, so alignment, comments and the
 * token's `$description` all survive.
 */
export function renameKey(text: string, path: string[], newKey: string): string {
  const root = parse(text);
  if (!root) { return text; }

  const valueNode = jsonc.findNodeAtLocation(root, path);
  const keyNode = valueNode?.parent?.children?.[0];
  if (!keyNode || keyNode.type !== 'string') { return text; }

  const renamed = applySplices(text, [
    { offset: keyNode.offset, length: keyNode.length, newText: JSON.stringify(newKey) },
  ]);

  return rewriteAliases(renamed, path.join('.'), [...path.slice(0, -1), newKey].join('.'));
}

// ── Insert / remove ────────────────────────────────────────────────────────

/** A token to write into a group. */
export interface NewJsonToken {
  key: string;
  value: unknown;
  type?: string;
  description?: string;
}

/** The `{ "$type": …, "$value": … }` body a new token is written as. */
function tokenBody(token: NewJsonToken): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (token.type)        { body.$type = token.type; }
  body.$value = token.value;
  if (token.description) { body.$description = token.description; }
  return body;
}

/**
 * Append tokens to the group at `groupPath`, creating missing ancestors.
 *
 * Appending — rather than inserting at an anchor — matches what the CSS engine
 * does when it writes a generated set at the end of the `:root` block.
 *
 * Spliced in after the group's last member rather than written with
 * `jsonc.modify`, because modify runs its formatter across the edited range and
 * reflows whichever property it lands next to: appending one shade to a
 * column-aligned ramp would silently explode the shade above it into four
 * lines. New entries copy the layout of the member they follow, so a file of
 * one-line tokens gets a one-line token.
 */
export function insertTokens(
  text: string,
  groupPath: string[],
  tokens: NewJsonToken[],
): string {
  if (tokens.length === 0) { return text; }

  const root = parse(text);
  const group = root ? jsonc.findNodeAtLocation(root, groupPath) : undefined;
  const lastMember = group?.type === 'object'
    ? group.children?.filter(c => c.type === 'property').pop()
    : undefined;

  // No group yet (or an empty one): nothing adjacent to disturb, so let jsonc
  // create the structure and format it.
  if (!group || !lastMember) {
    const formattingOptions = detectFormatting(text);
    let out = text;
    for (const token of tokens) {
      const edits = jsonc.modify(out, [...groupPath, token.key], tokenBody(token), { formattingOptions });
      out = jsonc.applyEdits(out, edits);
    }
    return out;
  }

  const { eol = '\n', tabSize = 2, insertSpaces = true } = detectFormatting(text);
  const lineStart = text.lastIndexOf('\n', lastMember.offset) + 1;
  const indent    = /^[ \t]*/.exec(text.slice(lineStart, lastMember.offset))?.[0]
                    ?? (insertSpaces ? ' '.repeat(tabSize) : '\t');

  // Match the neighbour: a single-line member gets single-line additions.
  const memberText = text.slice(lastMember.offset, lastMember.offset + lastMember.length);
  const singleLine = !memberText.includes('\n');
  const inner      = insertSpaces ? ' '.repeat(tabSize) : '\t';

  const render = (token: NewJsonToken): string => {
    const body = tokenBody(token);
    if (singleLine) {
      const pairs = Object.entries(body).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
      return `${JSON.stringify(token.key)}: { ${pairs.join(', ')} }`;
    }
    const pairs = Object.entries(body)
      .map(([k, v]) => `${indent}${inner}${JSON.stringify(k)}: ${JSON.stringify(v)}`);
    return `${JSON.stringify(token.key)}: {${eol}${pairs.join(`,${eol}`)}${eol}${indent}}`;
  };

  const addition = tokens.map(t => `,${eol}${indent}${render(t)}`).join('');
  return applySplices(text, [
    { offset: lastMember.offset + lastMember.length, length: 0, newText: addition },
  ]);
}

/**
 * Delete the token or group at `path`.
 *
 * Done as a splice rather than `jsonc.modify(…, undefined)`: modify runs its
 * formatter over the edited range, which re-wraps whichever neighbour happens to
 * sit next to the hole. Cutting the property's own line — plus the comma that
 * joined it to its siblings — leaves every other line byte-identical.
 */
export function removeAtPath(text: string, path: string[]): string {
  const property = findPropertyNode(text, path);
  if (!property) { return text; }

  let start = property.offset;
  let end   = property.offset + property.length;

  // Take the separating comma with the property, whichever side it is on.
  let after = end;
  while (after < text.length && /[ \t]/.test(text[after])) { after++; }
  if (text[after] === ',') {
    end = after + 1;
  } else {
    let before = start;
    while (before > 0 && /\s/.test(text[before - 1])) { before--; }
    if (text[before - 1] === ',') { start = before - 1; }
  }

  // Swallow the now-blank line so deletion does not leave one behind.
  let lineStart = start;
  while (lineStart > 0 && /[ \t]/.test(text[lineStart - 1])) { lineStart--; }
  if (lineStart === 0 || text[lineStart - 1] === '\n') {
    start = lineStart;
    while (end < text.length && /[ \t\r]/.test(text[end])) { end++; }
    if (text[end] === '\n') { end++; }
  }

  return applySplices(text, [{ offset: start, length: end - start, newText: '' }]);
}

// ── Move (VAR-170) ─────────────────────────────────────────────────────────

/** A token cut out of a file: its `"key": …` text as written, and the indentation it had. */
export interface CutToken { key: string; source: string; indent: string; value: unknown }

/**
 * Cut tokens out of a file and keep their text exactly as written, so the value,
 * `$type`, description and extensions arrive byte for byte at the other end. Paths
 * that are not in the file are skipped; compare the counts to find them.
 */
export function takeJsonTokens(text: string, paths: readonly string[][]): { text: string; taken: CutToken[] } {
  const taken: CutToken[] = [];
  for (const path of paths) {
    const property = findPropertyNode(text, path);
    const valueNode = property?.children?.[1];
    if (!property || !valueNode) { continue; }
    const lineStart = text.lastIndexOf('\n', property.offset) + 1;
    taken.push({
      key:    path[path.length - 1],
      source: text.slice(property.offset, property.offset + property.length),
      indent: /^[ \t]*/.exec(text.slice(lineStart, property.offset))?.[0] ?? '',
      value:  jsonc.getNodeValue(valueNode),
    });
  }
  let out = text;
  for (const path of paths) { out = removeAtPath(out, path); }
  return { text: out, taken };
}

/**
 * Paste cut tokens into the group at `groupPath`: after the `after` sibling, before
 * the `before` one, else at the end. A group with no siblings to copy the layout from
 * is written by `jsonc`, which formats it.
 */
export function placeJsonTokens(
  text: string, groupPath: string[], cut: readonly CutToken[], at: { after?: string; before?: string } = {},
): string {
  if (cut.length === 0) { return text; }
  const root = parse(text);
  const group = root ? jsonc.findNodeAtLocation(root, groupPath) : undefined;
  const members = group?.type === 'object' ? group.children?.filter(c => c.type === 'property') ?? [] : [];

  if (members.length === 0) {
    const formattingOptions = detectFormatting(text);
    let out = text;
    for (const token of cut) {
      out = jsonc.applyEdits(out, jsonc.modify(out, [...groupPath, token.key], token.value, { formattingOptions }));
    }
    return out;
  }

  const keyOf = (n: jsonc.Node) => n.children?.[0]?.value as string | undefined;
  const afterNode  = at.after  ? members.find(n => keyOf(n) === at.after)  : undefined;
  const beforeNode = at.before ? members.find(n => keyOf(n) === at.before) : undefined;
  const neighbour  = afterNode ?? beforeNode ?? members[members.length - 1];
  const { eol = '\n' } = detectFormatting(text);
  const lineStart  = text.lastIndexOf('\n', neighbour.offset) + 1;
  const indent     = /^[ \t]*/.exec(text.slice(lineStart, neighbour.offset))?.[0] ?? '';

  // Each entry is shifted from the indentation it was cut at to the one it lands at.
  const render = (t: CutToken) => t.source.split('\n')
    .map((l, i) => (i === 0 ? l : l.startsWith(t.indent) ? indent + l.slice(t.indent.length) : l)).join(eol);
  const entries = cut.map(render);

  const next = afterNode ? members[members.indexOf(afterNode) + 1] : undefined;
  if (beforeNode && !afterNode) {
    return applySplices(text, [{ offset: beforeNode.offset, length: 0, newText: entries.map(e => `${e},${eol}${indent}`).join('') }]);
  }
  if (next) {
    return applySplices(text, [{ offset: next.offset, length: 0, newText: entries.map(e => `${e},${eol}${indent}`).join('') }]);
  }
  const end = neighbour.offset + neighbour.length;
  return applySplices(text, [{ offset: end, length: 0, newText: entries.map(e => `,${eol}${indent}${e}`).join('') }]);
}

// ── Reorder ────────────────────────────────────────────────────────────────

/**
 * Reorder a group's token keys to match `orderedKeys`.
 *
 * The one operation that cannot be a splice: key order is a property of the
 * whole object literal, so the document is reparsed, reordered and reserialized.
 * The resulting diff is formatting-normalised — accepted here because the edit
 * is itself a rewrite of that group's layout.
 *
 * Numeric-looking keys ("50", "100") cannot carry order in JS objects at all;
 * `reorderGroup` detects that and persists the order under
 * `$extensions["net.lonko.varcanvas"].order` instead (or the legacy
 * `net.lonko.tokenflow` namespace, read as a fallback).
 */
export function reorderTokenKeys(text: string, groupPath: string[], orderedKeys: string[]): string {
  // jsonc.parse is lenient to a fault — it returns {} for unparseable input
  // rather than throwing, which would quietly truncate the file to "{}".
  const errors: jsonc.ParseError[] = [];
  const doc = jsonc.parse(text, errors) as JsonGroup;
  if (errors.length > 0 || !doc || typeof doc !== 'object') { return text; }
  return serializeDtcg(reorderGroup(doc, groupPath, orderedKeys));
}

// ── Scaffold ───────────────────────────────────────────────────────────────

/** A fresh DTCG document for a new design system. */
export function scaffoldTokenFile(groupKey: string, tokens: NewJsonToken[]): string {
  const group: Record<string, unknown> = {};
  for (const token of tokens) {
    const body: Record<string, unknown> = {};
    if (token.type) { body.$type = token.type; }
    body.$value = token.value;
    group[token.key] = body;
  }
  return serializeDtcg({
    $schema: 'https://design-tokens.github.io/community-group/format/',
    [groupKey]: group,
  });
}

// ── CSS ↔ DTCG value shaping ───────────────────────────────────────────────
//
// The canvas speaks CSS: every value it hands back is a string, and a reference
// is `var(--other-token)`. A DTCG file wants JSON types and `{other.path}`
// aliases. These translate between the two so an edit made on the canvas lands
// in the token file in the shape Style Dictionary expects.

/**
 * Type-safe stand-in for a severed reference: a colour-ish token becomes
 * `transparent` (which renders as nothing), anything else becomes `initial`.
 */
export function defaultValueFor(tokenName: string): string {
  const lc = tokenName.toLowerCase();
  return /color|bg|background|border|fill|shadow/.test(lc) ? 'transparent' : 'initial';
}

/**
 * What "Remap as…" writes into a token file: the DTCG `$type` the category
 * stands for, and a value that is valid for it. Without the `$type` the old one
 * would stay, and Style Dictionary would keep transforming the value as that
 * type — `400` on a `color` token comes back as the hex shorthand `#440000`.
 *
 * Text is the agnostic `string` type (VAR-174), which takes any content. Every category of
 * the sidebar a token can be in is here: see `lib/remap.ts`.
 */
export function remapTarget(category: RemapCategory | 'text'): { dtcgType: string; reset: string } {
  return remapSpec(normaliseRemapCategory(category) ?? 'string');
}

/**
 * Coerce a value typed into the canvas back to the JSON type it belongs in.
 *
 * The canvas edits everything as a string, but `{"$type":"number","$value":700}`
 * must stay a JSON number — writing `"700"` there changes the token's shape and
 * breaks any Style Dictionary transform that does arithmetic on it.
 */
export function coerceJsonValue(raw: string, dtcgType?: string): unknown {
  const trimmed = raw.trim();
  if (dtcgType === 'number' || dtcgType === 'fontWeight') {
    const n = Number(trimmed);
    if (trimmed !== '' && !Number.isNaN(n)) { return n; }
  }
  if (dtcgType === 'boolean') {
    if (trimmed === 'true')  { return true; }
    if (trimmed === 'false') { return false; }
  }
  if (dtcgType === 'cubicBezier') {
    const m = /^cubic-bezier\(([^)]+)\)$/.exec(trimmed);
    if (m) {
      const parts = m[1].split(',').map(s => Number(s.trim()));
      if (parts.length === 4 && parts.every(n => !Number.isNaN(n))) { return parts; }
    }
  }
  // String (VAR-174): the CSS quotes are syntax, not content.
  if (dtcgType === 'string') {
    const quoted = /^(["'])([\s\S]*)\1$/.exec(trimmed);
    if (quoted) { return quoted[2].replace(/\\(["'\\])/g, '$1'); }
  }
  if (dtcgType === 'fontFamily' && trimmed.includes(',')) {
    return trimmed.split(',').map(s => s.trim().replace(/^['"]|['"]$/g, ''));
  }
  return trimmed;
}

/**
 * Work out which JSON key a CSS-name rename actually changes.
 *
 * The canvas renames whole custom properties (`--surface-app` → `--surface-canvas`)
 * but a DTCG file stores that as a leaf key inside a group, so only the part
 * past the group prefix moves. When the new name leaves the group prefix behind
 * entirely, the whole remainder becomes the leaf — the token is renamed in place
 * rather than being silently relocated to a group the user did not ask for.
 */
export function leafKeyFor(oldName: string, newName: string, tokenPath: string[]): string {
  const bare = newName.replace(/^--/, '');
  const parentPrefix = tokenPath.slice(0, -1).join('-');
  if (parentPrefix && bare.startsWith(`${parentPrefix}-`)) {
    return bare.slice(parentPrefix.length + 1);
  }
  return bare;
}

/**
 * Translate a CSS-shaped value from the canvas into the DTCG form that belongs
 * in a token file: `var(--other)` becomes the `{other.path}` alias Style
 * Dictionary resolves, and everything else keeps its JSON type.
 */
export function cssValueToDtcg(value: string, graph: TokenGraph, name = ''): unknown {
  const aliasFor = (cssName: string): string | undefined => {
    const target = graph.tokens.find(t => t.name === cssName && Array.isArray(t.jsonPath));
    return target?.jsonPath ? `{${target.jsonPath.join('.')}}` : undefined;
  };
  const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value.trim());
  if (ref) {
    const alias = aliasFor(ref[1]);
    if (alias) { return alias; }
  }
  const type = dtcgTypeFor(name, value);
  if (type === 'shadow')     { return shadowToDtcg(parseShadow(value)!, aliasFor); }
  if (type === 'typography') { return fontToDtcg(parseFont(value)!, aliasFor); }
  return coerceJsonValue(value, type);
}

/**
 * Best-guess DTCG `$type` for a value the canvas generated.
 *
 * One inference, shared with the CSS read path (VAR-130) — a value written to
 * a JSON file must get the same type it would have been read back with.
 */
export function dtcgTypeFor(name: string, value: string): string | undefined {
  const inferred = inferDtcgType(name, value);
  // A composite `$type` demands an object `$value`. Shadows and typography
  // have their writers (VAR-160, VAR-159). The other composites don't yet:
  // stamping `$type: "border"` on a plain string would emit a token no DTCG
  // tool can read, so those are written untyped until their phase lands.
  if (inferred === 'shadow' || inferred === 'typography') { return inferred; }
  return isCompositeType(inferred) ? undefined : inferred;
}
