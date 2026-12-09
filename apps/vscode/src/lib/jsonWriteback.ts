// ── SPIKE01: order-preserving DTCG JSON write-back engine ───────────────────
//
// Pure functions over parsed DTCG documents — no vscode or fs dependencies.
//
// JavaScript objects preserve string-key insertion order, and JSON.parse /
// JSON.stringify honour it. Every mutation here rebuilds the affected group
// with keys in the intended order, so serializing the document yields a file
// whose token order matches the display order — the same "explicit order is
// file order" contract the CSS engine provides.
//
// Documents are treated as opaque nested records; only the keys named in an
// operation are touched. $-prefixed meta keys ($schema, $type, $extensions…)
// always keep their position relative to the group's token keys.

export type JsonGroup = Record<string, unknown>;

// ── Path helpers ────────────────────────────────────────────────────────────

/** Follow a dot-path into the document; returns undefined if any hop is missing. */
export function getAtPath(doc: JsonGroup, path: string[]): unknown {
  let node: unknown = doc;
  for (const key of path) {
    if (typeof node !== 'object' || node === null) { return undefined; }
    node = (node as JsonGroup)[key];
  }
  return node;
}

/** Rebuild `obj` with the same entries but `oldKey` renamed to `newKey`, in place order. */
function renameKeyOrdered(obj: JsonGroup, oldKey: string, newKey: string): JsonGroup {
  const out: JsonGroup = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k === oldKey ? newKey : k] = v;
  }
  return out;
}

/** Replace the group at `path` with `newGroup` (rebuilding each ancestor to keep order). */
function replaceAtPath(doc: JsonGroup, path: string[], newGroup: JsonGroup): JsonGroup {
  if (path.length === 0) { return newGroup; }
  const [head, ...rest] = path;
  const child = doc[head];
  if (typeof child !== 'object' || child === null) { return doc; }
  const out: JsonGroup = {};
  for (const [k, v] of Object.entries(doc)) {
    out[k] = k === head ? replaceAtPath(v as JsonGroup, rest, newGroup) : v;
  }
  return out;
}

// ── Group (array) rename ────────────────────────────────────────────────────

/**
 * Rename a token group — e.g. `["shade-neutral"]` → "shade-gray" — and update
 * every `{shade-neutral.*}` reference in the document. Key order inside the
 * renamed group and its parent is preserved.
 */
export function renameGroup(doc: JsonGroup, path: string[], newKey: string): JsonGroup {
  if (path.length === 0) { return doc; }
  const parentPath = path.slice(0, -1);
  const oldKey = path[path.length - 1];

  const parent = (parentPath.length === 0 ? doc : getAtPath(doc, parentPath)) as JsonGroup | undefined;
  if (!parent || !(oldKey in parent)) { return doc; }

  const renamedParent = renameKeyOrdered(parent, oldKey, newKey);
  const withRename = parentPath.length === 0
    ? renamedParent
    : replaceAtPath(doc, parentPath, renamedParent);

  // Rewrite references: {old.path.x} → {new.path.x}
  const oldRefPrefix = [...parentPath, oldKey].join('.');
  const newRefPrefix = [...parentPath, newKey].join('.');
  return rewriteRefs(withRename, oldRefPrefix, newRefPrefix);
}

/** Rewrite `{prefix...}` DTCG alias references throughout the document. */
export function rewriteRefs(doc: JsonGroup, oldPrefix: string, newPrefix: string): JsonGroup {
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') {
      if (node.startsWith(`{${oldPrefix}.`) || node === `{${oldPrefix}}`) {
        return `{${newPrefix}${node.slice(oldPrefix.length + 1)}`;
      }
      return node;
    }
    if (Array.isArray(node)) { return node.map(walk); }
    if (typeof node === 'object' && node !== null) {
      const out: JsonGroup = {};
      for (const [k, v] of Object.entries(node)) { out[k] = walk(v); }
      return out;
    }
    return node;
  };
  return walk(doc) as JsonGroup;
}

// ── Reorder ─────────────────────────────────────────────────────────────────

const TFLOW_NS        = 'net.lonko.varcanvas';
const TFLOW_NS_LEGACY  = 'net.lonko.tokenflow';

/**
 * Reorder the token keys of the group at `path` to match `orderedKeys`,
 * using slot permutation (same contract as the CSS engine): listed keys are
 * placed in the given order at the positions they previously occupied;
 * unlisted keys and $meta keys stay put.
 *
 * ⚠ SPIKE FINDING — JS/JSON cannot express arbitrary order for integer-like
 * keys: `{"5":…,"2":…}` always iterates (and stringifies) as 2,5. Numeric
 * DTCG steps ("50","100",…) therefore can't carry explicit order via key
 * order. When the requested order is not representable, it is persisted in
 * `$extensions["net.lonko.varcanvas"].order` on the group instead, and
 * `groupOrder()` is the read-side that honours it. A group whose order was
 * previously persisted under the legacy `net.lonko.tokenflow` namespace (from
 * before the varCanvas rename) is read either way, and migrates to the
 * current namespace the moment it's reordered again.
 */
export function reorderGroup(doc: JsonGroup, path: string[], orderedKeys: string[]): JsonGroup {
  const group = (path.length === 0 ? doc : getAtPath(doc, path)) as JsonGroup | undefined;
  if (!group) { return doc; }

  const present = orderedKeys.filter(k => k in group);
  if (present.length < 2) { return doc; }
  const participating = new Set(present);

  const out: JsonGroup = {};
  let cursor = 0;
  for (const [k, v] of Object.entries(group)) {
    if (k === '$extensions') { continue; }  // re-attached below (possibly updated)
    if (participating.has(k)) {
      const incoming = present[cursor++];
      out[incoming] = group[incoming];
    } else {
      out[k] = v;
    }
  }

  // Detect whether JS key ordering can represent the request; if not, persist
  // the explicit order in the var(anvas $extensions namespace.
  const achieved = Object.keys(out).filter(k => participating.has(k));
  const representable = achieved.every((k, i) => k === present[i]);

  const prevExt = (group.$extensions ?? {}) as JsonGroup;
  const prevTflow = (prevExt[TFLOW_NS] ?? prevExt[TFLOW_NS_LEGACY] ?? {}) as JsonGroup;
  // Drop the legacy key from whatever we carry forward — any write migrates
  // the group to the current namespace in place.
  const { [TFLOW_NS_LEGACY]: _legacy, ...prevExtCurrent } = prevExt;

  if (!representable) {
    out.$extensions = { ...prevExtCurrent, [TFLOW_NS]: { ...prevTflow, order: present } };
  } else if (Object.keys(prevExt).length > 0) {
    // Order became representable — drop a stale explicit order, keep the rest.
    const { order: _stale, ...restTflow } = prevTflow;
    const ext: JsonGroup = { ...prevExtCurrent };
    if (Object.keys(restTflow).length > 0) { ext[TFLOW_NS] = restTflow; }
    else { delete ext[TFLOW_NS]; }
    if (Object.keys(ext).length > 0) { out.$extensions = ext; }
  }

  return path.length === 0 ? out : replaceAtPath(doc, path, out);
}

/**
 * Read-side of explicit ordering: the group's token keys in display order —
 * the `$extensions["net.lonko.varcanvas"].order` array when present (current
 * or legacy `net.lonko.tokenflow` namespace; stale or unknown entries
 * reconciled), natural key order otherwise.
 */
export function groupOrder(group: JsonGroup): string[] {
  const tokenKeys = Object.keys(group).filter(k => !k.startsWith('$'));
  const ext = (group.$extensions ?? {}) as JsonGroup;
  const tflow = (ext[TFLOW_NS] ?? ext[TFLOW_NS_LEGACY] ?? {}) as JsonGroup;
  const stored = tflow.order;
  if (!Array.isArray(stored)) { return tokenKeys; }
  const known = (stored as string[]).filter(k => tokenKeys.includes(k));
  const missing = tokenKeys.filter(k => !known.includes(k));
  return [...known, ...missing];
}

// ── Insert / remove ─────────────────────────────────────────────────────────

/**
 * Insert a token (or subgroup) into the group at `path`, immediately after
 * `anchorKey` (or at the end when no anchor). Existing key order preserved.
 */
export function insertIntoGroup(
  doc: JsonGroup,
  path: string[],
  key: string,
  value: unknown,
  anchorKey?: string,
): JsonGroup {
  const group = (path.length === 0 ? doc : getAtPath(doc, path)) as JsonGroup | undefined;
  if (!group) { return doc; }

  const out: JsonGroup = {};
  let inserted = false;
  for (const [k, v] of Object.entries(group)) {
    if (k === key) { continue; }  // re-insert replaces
    out[k] = v;
    if (anchorKey !== undefined && k === anchorKey) {
      out[key] = value;
      inserted = true;
    }
  }
  if (!inserted) { out[key] = value; }

  return path.length === 0 ? out : replaceAtPath(doc, path, out);
}

/** Remove a key from the group at `path`. */
export function removeFromGroup(doc: JsonGroup, path: string[], key: string): JsonGroup {
  const group = (path.length === 0 ? doc : getAtPath(doc, path)) as JsonGroup | undefined;
  if (!group || !(key in group)) { return doc; }
  const out: JsonGroup = {};
  for (const [k, v] of Object.entries(group)) {
    if (k !== key) { out[k] = v; }
  }
  return path.length === 0 ? out : replaceAtPath(doc, path, out);
}

// ── Scaffold ────────────────────────────────────────────────────────────────

export interface DtcgSeedToken {
  path: string[];          // e.g. ['seed', 'primary']
  type: string;            // DTCG $type
  value: unknown;          // DTCG $value
}

/** Create a fresh DTCG document from scratch. */
export function scaffoldDtcg(seeds: DtcgSeedToken[]): JsonGroup {
  let doc: JsonGroup = {
    $schema: 'https://design-tokens.github.io/community-group/format/',
  };
  for (const seed of seeds) {
    const parentPath = seed.path.slice(0, -1);
    const key = seed.path[seed.path.length - 1];
    // Ensure ancestors exist
    let node = doc;
    for (const hop of parentPath) {
      if (typeof node[hop] !== 'object' || node[hop] === null) { node[hop] = {}; }
      node = node[hop] as JsonGroup;
    }
    doc = insertIntoGroup(doc, parentPath, key, { $type: seed.type, $value: seed.value });
  }
  return doc;
}

// ── Serialization ───────────────────────────────────────────────────────────

/** Stable 2-space serialization with trailing newline (project convention). */
export function serializeDtcg(doc: JsonGroup): string {
  return JSON.stringify(doc, null, 2) + '\n';
}
