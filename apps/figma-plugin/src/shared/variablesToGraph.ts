// A snapshot of Figma's variables, as the token graph the canvas draws (VAR-208).
//
// Pure: plain data in, plain data out, so it runs in either thread and is
// tested without Figma. The decisions are those of the VAR-204 spike ("Figma
// plugin - Variables API mapping"):
//
//   - a variable is a token; its CSS name is derived from its path, and its id
//     is its identity (see cssName.ts);
//   - an alias is a reference, by id, so a rename keeps every line;
//   - a mode is a theme. A collection's DEFAULT mode is the base, whatever its
//     name; its other modes become themes. A single-mode collection is
//     declared once, in the base, and inherited by every theme;
//   - a collection plays the part of a file, and sets come from slash groups,
//     not from collections: Figma's `Tiers` collection holds primitives,
//     semantics and objects together, so tiers are inferred from alias depth
//     exactly as they are for CSS.

import { inferJsonThemes } from '@varcanvas/token-model/lib/themeInference';
import { categoryFromCss } from '@varcanvas/token-model/lib/dtcgType';
import { resolveThemedTokens } from '@varcanvas/token-model/lib/themedGraph';
import type { TokenEntry, TokenGraph } from '@varcanvas/token-model/tokenParser';
import { assignCssNames, slugName, variablePath } from './cssName';
import { isAlias, type SnapCollection, type SnapVariable, type VariableSnapshot } from './variableSnapshot';
import { mapLiteral } from './variableValues';

/** What a write-back needs to find the Figma object behind a card. JSON-safe. */
export interface FigmaIndex {
  /** CSS name to variable id. One id per name, whatever the theme. */
  variableIdByName: Record<string, string>;
  /** Variable id to CSS name. */
  nameById: Record<string, string>;
  /** Collection id, then theme, then the mode that theme is in that collection. The default mode is under the base theme. */
  modeIdByTheme: Record<string, Record<string, string>>;
  /** The Figma collection each file name stands for. */
  collectionIdByFile: Record<string, string>;
}

export interface AdaptedGraph {
  graph: TokenGraph;
  index: FigmaIndex;
}

const TIERS = { '0': 'Primitive', '1': 'Semantic', '2': 'Component' };

/** Types with no swatch of their own on the canvas. */
const NO_SWATCH: ReadonlySet<string> = new Set(['boolean', 'duration', 'cubicBezier']);

/** Variables in the order the API lists a collection's, then any it did not list. */
function orderedVariables(snapshot: VariableSnapshot): Array<{ v: SnapVariable; c: SnapCollection; ci: number; di: number }> {
  const byId = new Map(snapshot.variables.map(v => [v.id, v]));
  const out: Array<{ v: SnapVariable; c: SnapCollection; ci: number; di: number }> = [];
  const placed = new Set<string>();
  snapshot.collections.forEach((c, ci) => {
    let di = 0;
    for (const id of c.variableIds) {
      const v = byId.get(id);
      if (v && v.collectionId === c.id && !placed.has(id)) { placed.add(id); out.push({ v, c, ci, di: di++ }); }
    }
    for (const v of snapshot.variables) {
      if (v.collectionId === c.id && !placed.has(v.id)) { placed.add(v.id); out.push({ v, c, ci, di: di++ }); }
    }
  });
  return out;
}

export function snapshotToGraph(snapshot: VariableSnapshot, opts: { activeTheme?: string } = {}): AdaptedGraph {
  const diagnostics: string[] = [];
  const rows = orderedVariables(snapshot);
  const orphans = snapshot.variables.length - rows.length;
  if (orphans > 0) { diagnostics.push(`${orphans} variable${orphans === 1 ? ' belongs' : 's belong'} to no known collection and ${orphans === 1 ? 'is' : 'are'} not shown.`); }

  // ── Names ─────────────────────────────────────────────────────────────────
  const { names } = assignCssNames(rows.map(({ v, c }) => ({
    id: v.id, name: v.name, collectionId: c.id, collectionName: c.name, codeSyntax: v.codeSyntax,
  })));
  // A CSS name that had to be changed (a clash, or nothing usable in the path) is no note: people see the Figma path,
  // which Figma keeps unique within a collection, so the CSS name is only how the canvas tells variables apart.

  // ── Themes: modes, in first-seen order, the first multi-mode collection's default first ─
  const multi = snapshot.collections.filter(c => c.modes.length > 1);
  const modeName = (c: SnapCollection, modeId: string) => c.modes.find(m => m.modeId === modeId)?.name ?? modeId;
  const baseTheme = multi.length > 0 ? modeName(multi[0], multi[0].defaultModeId) : '';
  const themes: string[] = multi.length > 0 ? [baseTheme] : [];
  for (const c of multi) {
    for (const m of c.modes) {
      if (m.modeId === c.defaultModeId) { continue; }
      if (m.name === baseTheme) {
        diagnostics.push(`"${c.name}": its mode "${m.name}" has the name of the base theme and is not shown.`);
        continue;
      }
      if (!themes.includes(m.name)) { themes.push(m.name); }
    }
  }
  const themed = themes.length > 0;

  // ── Rows: one per variable and mode ──────────────────────────────────────────
  const byTheme = new Map<string, TokenEntry[]>(themes.map(t => [t, []]));
  if (!themed) { byTheme.set('', []); }
  const baseKey = themed ? baseTheme : '';
  const missing = new Set<string>();
  const unsupported: string[] = [];
  const modeIdByTheme: FigmaIndex['modeIdByTheme'] = {};

  for (const { v, c, ci, di } of rows) {
    const name = names.get(v.id)!;
    for (const mode of c.modes) {
      const isDefault = mode.modeId === c.defaultModeId;
      const theme = isDefault ? baseKey : mode.name;
      if (!isDefault && mode.name === baseTheme) { continue; }
      (modeIdByTheme[c.id] ??= {})[theme] = mode.modeId;

      const value = v.valuesByMode[mode.modeId];
      // `jsonPath` is the DTCG path: the groups and the variable, so `file` (the collection) and it spell the Figma path.
      const entry: TokenEntry = { name, rawValue: '', refs: [], file: c.name, jsonPath: v.name.split('/'), declIndex: di, fileIndex: ci, level: 0 };
      if (themed) { entry.theme = theme; }

      if (isAlias(value)) {
        const target = names.get(value.id);
        const refName = target ?? `--external-${slugName(value.id).replace(/^--/, '') || 'unknown'}`;
        if (!target) { missing.add(`${variablePath(c.name, v.name)} aliases a variable that is not in this file (${value.id}).`); }
        entry.rawValue = `var(${refName})`;
        entry.refs = [refName];
        if (v.remote) { entry.editable = false; }
      } else {
        const mapped = mapLiteral(v, value);
        entry.rawValue = mapped.rawValue;
        if (mapped.dtcgType) { entry.dtcgType = mapped.dtcgType; }
        // The swatch kind is read from the value; a boolean, a duration and an easing have none, and a name must not give them one.
        const type = mapped.dtcgType && !NO_SWATCH.has(mapped.dtcgType) ? categoryFromCss(name, mapped.rawValue) : undefined;
        if (type) { entry.type = type; }
        if (!mapped.editable || v.remote) { entry.editable = false; }
        if (mapped.unsupported) { unsupported.push(`${variablePath(c.name, v.name)} (${v.resolvedType}) has a value this plugin cannot read yet; it is shown read-only.`); }
      }
      byTheme.get(theme)!.push(entry);
    }
  }
  diagnostics.push(...[...missing].sort(), ...[...new Set(unsupported)].sort());

  // ── Levels, types and one card per (set, theme): shared with the JSON reader ──
  const { tokens, collections } = resolveThemedTokens(byTheme, baseKey);
  if (!themed) {
    for (const t of tokens) { delete t.theme; }
    for (const c of collections) { delete c.theme; }
  }

  const files = snapshot.collections.map(c => c.name);
  const themeInfo = themed ? inferJsonThemes(themes.map(id => ({ id }))) : undefined;
  const activeTheme = themed ? (opts.activeTheme && themes.includes(opts.activeTheme) ? opts.activeTheme : baseTheme) : undefined;

  const graph: TokenGraph = {
    tokens,
    files,
    collections,
    tiers: { ...TIERS },
    tflowCollections: [],
    tierOverrides: {},
    // The collections' own order is all the API gives, so it is a guess at load order.
    fileOrder: files,
    fileOrderMethod: 'unknown',
    ...(themed ? { themes, themeInfo, defaultTheme: baseTheme, activeTheme } : {}),
    diagnostics,
  };

  const nameById: Record<string, string> = {};
  const variableIdByName: Record<string, string> = {};
  for (const [id, name] of names) { nameById[id] = name; variableIdByName[name] = id; }
  const collectionIdByFile: Record<string, string> = {};
  for (const c of snapshot.collections) { collectionIdByFile[c.name] = c.id; }

  return { graph, index: { variableIdByName, nameById, modeIdByTheme, collectionIdByFile } };
}
