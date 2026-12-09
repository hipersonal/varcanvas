// Applying a Set Reversal to CSS: what to write, and where.
//
// Pure — text in, text out — so the rules (one scope only, never a nested one
// it cannot reach, nothing silently skipped) are tested without VS Code.

import { expectedMembers } from './converters';
import type { SetView } from './setMapping';
import { insertDecls, scanDecls, setDeclValues } from './writeback';
import { coerceJsonValue, insertTokens, leafKeyFor, setTokenAlias, setTokenValue } from './jsonEdit';

export interface ReversalTarget {
  prefix: string;
  /** The scope key the output is declared in: `:root`, `[data-theme="dark"]`, `@media … :root`. */
  scope?: string;
  /** The file new members go into when the output lacks a step. */
  file:   string;
  tokens: ReadonlyArray<{ name: string; file: string }>;
}

export interface ReversalPlan {
  /** New text, only for the files that change. */
  files:    Map<string, string>;
  /** Members whose value was rewritten. */
  updated:  string[];
  /** Members the output lacked, now declared. */
  created:  string[];
  /** Members the writer cannot see a declaration for (a one-line `:root { --a: 1px }`). */
  notFound: string[];
  /** The values were copied, not aliased, because the converter is on a loop. */
  copied?:  boolean;
  /** Why nothing was written, when the whole plan was refused. */
  refused?: 'noScope' | 'nestedScope';
}

/** A scope the writer can both find and create members in: a plain selector, no at-rule. */
const isPlainScope = (scope: string) => !scope.includes('@');

export function planReversalCss(
  input: SetView,
  target: ReversalTarget,
  readText: (file: string) => string | undefined,
  /** Given for a converter on a loop: values are copied through it instead of aliased. */
  literalOf?: (rawValue: string) => string,
): ReversalPlan {
  const plan: ReversalPlan = { files: new Map(), updated: [], created: [], notFound: [], ...(literalOf ? { copied: true } : {}) };
  const scope = target.scope;
  // Without a scope the writer would rewrite a name in EVERY block that declares
  // it — the light value along with the dark one.
  if (!scope) { return { ...plan, refused: 'noScope' }; }

  const expected = expectedMembers(input, target.prefix, literalOf);
  const fileOf = new Map(target.tokens.map(t => [t.name, t.file]));

  // Existing members: rewrite in place, one file at a time.
  const byFile = new Map<string, Map<string, string>>();
  const missing: typeof expected = [];
  for (const e of expected) {
    const file = fileOf.get(e.name);
    if (!file) { missing.push(e); continue; }
    if (!byFile.has(file)) { byFile.set(file, new Map()); }
    byFile.get(file)!.set(e.name, e.value);
  }

  const texts = new Map<string, string>();
  const textOf = (file: string) => texts.get(file) ?? readText(file);

  for (const [file, values] of byFile) {
    const before = textOf(file);
    if (before === undefined) { plan.notFound.push(...values.keys()); continue; }
    const seen = new Set(scanDecls(before).filter(d => d.scope === scope).map(d => d.name));
    for (const name of values.keys()) { if (!seen.has(name)) { plan.notFound.push(name); } }

    const after = setDeclValues(before, values, scope);
    if (after !== before) { texts.set(file, after); }

    const was = new Map(scanDecls(before).filter(d => d.scope === scope).map(d => [d.name, d.value]));
    for (const [name, value] of values) {
      if (seen.has(name) && was.get(name) !== value) { plan.updated.push(name); }
    }
  }

  // Missing members: declared in the output's own block, or not at all.
  if (missing.length > 0) {
    if (!isPlainScope(scope)) {
      // `insertDecls` finds a block by its innermost selector, so an output inside
      // `@media (prefers-color-scheme: dark) { :root { … } }` would be written into
      // the base `:root` instead — the wrong theme, silently.
      plan.refused = 'nestedScope';
    } else {
      const before = textOf(target.file);
      if (before === undefined) { plan.notFound.push(...missing.map(m => m.name)); }
      else {
        const after = insertDecls(before, missing.map(m => ({ name: m.name, value: m.value })), { selector: scope });
        if (after !== before) { texts.set(target.file, after); plan.created.push(...missing.map(m => m.name)); }
      }
    }
  }

  for (const [file, text] of texts) { plan.files.set(file, text); }
  return plan;
}

// ── JSON (DTCG) ──────────────────────────────────────────────────────────────

export interface JsonTargetMember {
  name:      string;
  file:      string;
  /** DTCG path of the token in its file. */
  path:      string[];
  dtcgType?: string;
}

/**
 * The same write for a Style Dictionary project: each output member becomes an
 * alias of the input member it reverses to (`{brand.900}`), in the theme file
 * that declares it. A step the output lacks is added to the group of an
 * existing member, in that member's file.
 *
 * `pathOfName` turns a CSS name back into its DTCG path — the files hold
 * `{group.token}`, not `var(--group-token)`.
 */
export function planReversalJson(
  input: SetView,
  target: { prefix: string; tokens: ReadonlyArray<JsonTargetMember> },
  pathOfName: (name: string) => string[] | undefined,
  readText: (file: string) => string | undefined,
  /** Given for a converter on a loop: values are copied through it instead of aliased. */
  literalOf?: (rawValue: string) => string,
): ReversalPlan {
  const plan: ReversalPlan = { files: new Map(), updated: [], created: [], notFound: [], ...(literalOf ? { copied: true } : {}) };
  const expected = expectedMembers(input, target.prefix, literalOf);
  const have = new Map(target.tokens.map(t => [t.name, t]));
  const texts = new Map<string, string>();
  const textOf = (file: string) => texts.get(file) ?? readText(file);

  /** The DTCG value a CSS value stands for: an alias when it is a var(), else a literal. */
  const valueOf = (css: string, type?: string): unknown | undefined => {
    const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(css.trim());
    if (!ref) { return coerceJsonValue(css, type); }
    const path = pathOfName(ref[1]);
    return path ? `{${path.join('.')}}` : undefined;
  };

  const anchor = target.tokens[0];
  for (const e of expected) {
    const existing = have.get(e.name);
    const value = valueOf(e.value, (existing ?? anchor)?.dtcgType);
    if (value === undefined) { plan.notFound.push(e.name); continue; }

    if (existing) {
      const before = textOf(existing.file);
      if (before === undefined) { plan.notFound.push(e.name); continue; }
      const after = typeof value === 'string' && value.startsWith('{') && value.endsWith('}')
        ? setTokenAlias(before, existing.path, value.slice(1, -1).split('.'))
        : setTokenValue(before, existing.path, value);
      if (after !== before) { texts.set(existing.file, after); plan.updated.push(e.name); }
      continue;
    }

    // A step the output lacks: next to its siblings, in their file.
    if (!anchor) { plan.notFound.push(e.name); continue; }
    const before = textOf(anchor.file);
    if (before === undefined) { plan.notFound.push(e.name); continue; }
    const after = insertTokens(before, anchor.path.slice(0, -1), [{
      key: leafKeyFor(anchor.name, e.name, anchor.path), value, ...(anchor.dtcgType ? { type: anchor.dtcgType } : {}),
    }]);
    if (after !== before) { texts.set(anchor.file, after); plan.created.push(e.name); }
  }

  for (const [file, text] of texts) { plan.files.set(file, text); }
  return plan;
}
