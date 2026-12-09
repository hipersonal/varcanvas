import type { ThemeInfo } from '../../src/lib/themeInference';
import type { ImportEdge } from '../../src/lib/importGraph';
import type { ConverterView } from '../../src/lib/converters';
import type { ColumnRecord } from '../../src/lib/columns';

export type SortMode = 'workbench' | 'category' | 'explicit' | 'alpha';

/**
 * Order the Sort-by control cycles through on Ctrl/Cmd-click (VAR-127), and
 * the source of the default: a column with no stored criterion is in source
 * order, which is what the files say. Workbench order was added after the
 * ticket was written and stays a fourth criterion; only Explicit shows file
 * groups.
 */
export const SORT_MODE_CYCLE: readonly SortMode[] = ['workbench', 'category', 'explicit', 'alpha'];

export const DEFAULT_SORT_MODE: SortMode = 'explicit';

/** The criterion after `mode` in the cycle, wrapping at the end. */
export function nextSortMode(mode: SortMode): SortMode {
  const i = SORT_MODE_CYCLE.indexOf(mode);
  return SORT_MODE_CYCLE[(i + 1) % SORT_MODE_CYCLE.length];
}

// ── Core token entry ───────────────────────────────────────────────────────

/** One variant of a token drawn as a set: its declaration in that mode, theme or breakpoint, as a row. */
export interface ModeSetMember {
  /** Which variant it is (see `variantKeyOf`). */
  key:      string;
  /** Its connectors' id: the id its card would have, drawn split (`variantCardId`). */
  handleId: string;
  /** What tells it apart from the other members, one chip each: e.g. ["Dark"], ["≥ 768px"], ["Dark", "≥ 768px"]. */
  labels:   string[];
  /** The declaration in that variant. */
  token:    TokenEntry;
  /** The Variants filter leaves it out: it stays in the card, greyed out and read-only. */
  disabled: boolean;
}

/** A token's variants (light/dark, brand themes, breakpoints) as the members of one card. */
export interface ModeSet {
  /** Grouped by theme, default first; within a theme, every width first, then each breakpoint narrowest first. */
  members: ModeSetMember[];
  /** The member the token's own row stands for: lines drawn to the token land on it. */
  ownHandleId: string;
}

export interface TokenEntry {
  name: string;
  rawValue: string;
  refs: string[];
  file: string;
  /** 1-based line of the declaration in `file`, so the editor can jump to it. */
  line?: number;
  /** Position among the declarations of `file`, read from the file (VAR-191). */
  declIndex?: number;
  /** Position of `file` in the load order (`TokenGraph.fileOrder`), set by the host. */
  fileIndex?: number;
  level: number;
  /**
   * The depth the inference gave this token, kept once a column mapped as its
   * role has moved it (VAR-167). `level` is the column it is drawn in.
   */
  structLevel?: number;
  type?: 'color' | 'text' | 'spacing';
  /**
   * Theme this row is declared in. JSON sources: the build ('light', 'dark', …).
   * CSS sources: only a token declared *only* inside a theme; a base row has none.
   */
  theme?: string;
  /** Scope of the declaration this row stands for, e.g. `:root`. CSS sources only. */
  selector?: string;
  /** `base` (unconditional), `theme`, or `conditional`. CSS sources only. */
  scopeKind?: 'base' | 'theme' | 'conditional';
  /** The `@layer` it sits in. CSS sources only. */
  layer?: string;
  /** The `@media` conditions it sits in — breakpoints. CSS sources only. */
  media?: string[];
  /** Its other declarations — themed overrides, or the same property in another file. CSS only. */
  otherDecls?: Array<{
    selector: string; file: string; line?: number; rawValue: string;
    scopeKind?: 'base' | 'theme' | 'conditional'; theme?: string; layer?: string; media?: string[];
  }>;
  /**
   * The other declarations of this token shown alongside it as cards of their own —
   * its dark value under its light one, say. Derived for the view from `otherDecls`
   * and the Variants menu; never part of the graph the host sends.
   */
  variants?: TokenEntry[];
  /** On a card in {@link variants}: which variant it is (see `variantKeyOf`), for its id. */
  variantKey?: string;
  /**
   * Shown under a Variants filter although it declares nothing there: its base
   * declaration applies in that variant, and it reads a token the variant overrides
   * (see `projectTokens`). Derived for the view, like `variants`.
   */
  inheritedIn?: boolean;
  /**
   * Its variants (light/dark, brand themes, breakpoints), drawn as the members of
   * one card instead of a card each (see utils/modeSets.ts). Derived for the view, like `variants`.
   */
  modeSet?: ModeSet;
  /** DTCG path in the source JSON, e.g. ["font","h1","line-height"]. JSON sources only. */
  jsonPath?: string[];
  /** Workspace-relative JSON file declaring this token. JSON sources only. */
  jsonFile?: string;
  /**
   * The token's DTCG `$type` (VAR-130) — read from the file in JSON mode,
   * inferred from the value in CSS mode, and resolved through refs for
   * aliases. `type` above is the display category derived from it.
   */
  dtcgType?: string;
  /** False for composite values (shadow/typography objects) shown but not editable. */
  editable?: boolean;
  /**
   * Composite fields its CSS value has no room for — a typography token's
   * letterSpacing, which the `font` shorthand can't hold (VAR-159). JSON only.
   */
  compositeFields?: Record<string, string>;
}

// ── Collection (≥3 tokens sharing a prefix + scale suffix) ────────────────

export interface CollectionEntry {
  id: string;                              // == prefix (e.g. '--color-blue')
  prefix: string;
  label: string;                           // display name without '--'
  tokens: TokenEntry[];
  type: 'color' | 'text' | 'spacing' | 'unknown';
  level: number;
  /** The depth the inference gave this set; see {@link TokenEntry.structLevel}. */
  structLevel?: number;
  file: string;
  /** VAR-168: scope these values come from (`:root`, `[data-theme="dark"]`). */
  scope?: string;
  /** Theme name when the scope names one. */
  theme?: string;
  /** Scope shown on the card; only set when the set has more than one scope. */
  scopeLabel?: string;
}

// ── Curated collection from DTCG $extensions metadata ────────────────────

export interface TflowCollection {
  id:        string;
  members:   string[];   // token CSS names in display order
  collapsed: boolean;
}

// ── Graph payload (extension → webview) ───────────────────────────────────

export interface TokenGraph {
  tokens:           TokenEntry[];
  files:            string[];
  collections:      CollectionEntry[];
  tiers:            Record<string, string>;   // depth-band labels e.g. {"0":"Primitive"}
  tflowCollections: TflowCollection[];        // manually curated groups from DTCG metadata
  /** TOK-35: per-token tier overrides from DTCG $extensions (or sidecar). */
  tierOverrides?:   Record<string, number>;
  /** Themes present in this graph — the default first, then the others. Empty when unthemed. */
  themes?:          string[];
  /** Theme whose tokens the canvas shows; the rest ride along so switching is instant. JSON only. */
  activeTheme?:     string;
  /** What each theme is: a light or dark scheme, which is the default, and why we think so. */
  themeInfo?:       ThemeInfo[];
  /** The theme that applies with no selector. */
  defaultTheme?:    string;
  /** VAR-170: a fingerprint of what each file says, sent back with a drop so the extension can tell the canvas is stale. */
  fileRevs?:        Record<string, string>;
  /** VAR-166: tracked converters between two sets, and whether each is in sync. */
  converters?:      ConverterView[];
  /** VAR-194: the columns the user has shaped — ids, positions, titles, widths — as the sidecar remembers them. */
  columns?:         ColumnRecord[];
  /** Where the user dragged the sidebar's FILES list to (px), as the sidecar remembers it. */
  sidebarFilesHeight?: number;
  /** VAR-200: ids of the sets the user opened, as the sidecar remembers them. */
  expandedCollections?: string[];
  /** VAR-200: ids of the effect (composite) cards the user folded. */
  collapsedComposites?: string[];
  /** VAR-128: the file groups folded in an Explicit column, each as `<column id>|<file>`, as the sidecar remembers them. */
  collapsedFileGroups?: string[];
  /** VAR-202: ids of the variants the canvas is filtered to in a CSS project, as the sidecar remembers them. */
  activeVariants?: string[];
  /** Tokens the user pinned to the canvas, as the sidecar remembers them. */
  pinnedTokens?: string[];
  /** Cascade order of `files`, earliest first, so a later file wins (VAR-172). */
  fileOrder?:       string[];
  /** How much to trust `fileOrder`: a derived import graph is fact, `unknown` is a guess. */
  fileOrderMethod?: 'import-graph' | 'sd-config' | 'html' | 'user' | 'unknown';
  /** VAR-172: the `@import`s between workspace files — which file pulls in which. CSS projects only. */
  imports?:         ImportEdge[];
  /** Where this graph was read from — drives which write-back engine edits accept. */
  sourceMode?:      'css' | 'json' | 'scratch';
  /** Non-fatal problems worth surfacing (bad globs, transform mismatches). */
  diagnostics?:     string[];
  /** VAR-75: the user's include/exclude correction on file auto-detection. */
  fileScope?:       { excluded: string[]; extra: string[] };
}
