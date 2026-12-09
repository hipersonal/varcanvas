// Columns as things with an identity (VAR-194).
//
// A column used to be a number: "level 1". Its title, sort criterion, width and
// target folder were all filed under that number, so moving or merging a column
// meant re-filing everything under new numbers, and a title that was inferred
// from what the column held changed whenever the inference did. Nothing about
// a column survived a reload.
//
// Here a column is a record with
//   id       — never changes, whatever happens to its neighbours
//   position — a fractional index, so a column can be put between two others
//              without renumbering anything (and later, without rewriting the
//              sidecar entry of any other column)
//   kind     — `tier` holds tokens (its level is its rank among the tier
//              columns); `converters` holds converter nodes and is not a tier
// plus the per-column view state that used to be filed by number.
//
// Pure: no vscode, no fs. Shared by the extension (sidecar) and the webview.

export type ColumnKind = 'tier' | 'converters';
/** `workbench` is the user's own arrangement, kept in the sidecar and never written to a file. */
export type ColumnSort = 'workbench' | 'category' | 'explicit' | 'alpha';

/**
 * What a tier column is for. Tokens the inference puts in a tier land in the
 * first column with that role, counting from the left (VAR-167).
 */
export type ColumnRole = 'primitive' | 'semantic' | 'component';

export interface ColumnRecord {
  id:         string;
  /** Fractional index: records sort by this string, compared as plain text. */
  position:   string;
  kind:       ColumnKind;
  title?:     string;
  /** Card width, where the user has resized it. */
  width?:     number;
  /**
   * Folded to a narrow strip: its cards are not drawn (and nor are the lines to them),
   * and its title stands on its side. Only the view changes; nothing is moved or lost.
   */
  collapsed?: boolean;
  sortMode?:  ColumnSort;
  targetPath?: string;
  /** Set by "Map as…". Without one, the title decides (see {@link roleOfTitle}). */
  role?:      ColumnRole;
  /**
   * The order the user gave this column's cards in Workbench order: token and set
   * ids, top to bottom. Lives on the column so it is saved with it and goes with
   * it when the column moves.
   */
  workbenchOrder?: string[];
}

// ── Roles ────────────────────────────────────────────────────────────────────

const ROLE_WORDS: Record<string, ColumnRole> = {
  global: 'primitive', globals: 'primitive', primitive: 'primitive', primitives: 'primitive', base: 'primitive',
  semantic: 'semantic', semantics: 'semantic', alias: 'semantic', aliases: 'semantic', system: 'semantic',
  component: 'component', components: 'component',
};

/** The role a column title names, when it names one: "Global", "Aliases", "Components"… */
export function roleOfTitle(title: string | undefined): ColumnRole | undefined {
  return title ? ROLE_WORDS[title.trim().toLowerCase()] : undefined;
}

/** A tier column's role: what the user mapped it as, else what its title says. */
export function effectiveRole(col: Pick<ColumnRecord, 'role' | 'title' | 'kind'>): ColumnRole | undefined {
  return col.kind === 'tier' ? col.role ?? roleOfTitle(col.title) : undefined;
}

/** The structural depth the inference gives each role. Deeper tokens have no role to go to. */
export const ROLE_DEPTH: Record<ColumnRole, number> = { primitive: 0, semantic: 1, component: 2 };
export const roleOfDepth = (depth: number): ColumnRole | undefined =>
  (['primitive', 'semantic', 'component'] as const)[depth];

// ── Fractional positions ─────────────────────────────────────────────────────
//
// A position is the digits of a fraction in base 62 ("V" is one half). Any two
// positions have another between them, so inserting never renumbers. Positions
// never end in the zero digit, which keeps every fraction's spelling unique.

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ZERO = DIGITS[0];

function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    // Drop the prefix the two share; the answer shares it too.
    let n = 0;
    while ((a[n] ?? ZERO) === b[n]) { n++; }
    if (n > 0) { return b.slice(0, n) + midpoint(a.slice(n), b.slice(n)); }
  }
  const digitA = a ? DIGITS.indexOf(a[0]) : 0;
  const digitB = b !== null ? DIGITS.indexOf(b[0]) : DIGITS.length;
  if (digitB - digitA > 1) { return DIGITS[Math.round(0.5 * (digitA + digitB))]; }
  // The first digits are neighbours: go one digit deeper.
  if (b !== null && b.length > 1) { return b.slice(0, 1); }
  return DIGITS[digitA] + midpoint(a.slice(1), null);
}

/** A position strictly between `a` and `b`. Either may be absent: "before everything" / "after everything". */
export function positionBetween(a?: string, b?: string): string {
  if (a !== undefined && b !== undefined && a >= b) {
    throw new Error(`positionBetween: ${a} is not before ${b}`);
  }
  return midpoint(a ?? '', b ?? null);
}

export const isPosition = (s: unknown): s is string =>
  typeof s === 'string' && s.length > 0 && !s.endsWith(ZERO) && [...s].every(c => DIGITS.includes(c));

// ── Reading and ordering ─────────────────────────────────────────────────────

export const sortColumns = (cols: readonly ColumnRecord[]): ColumnRecord[] =>
  [...cols].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1));

export const tiersOf = (cols: readonly ColumnRecord[]): ColumnRecord[] =>
  sortColumns(cols).filter(c => c.kind === 'tier');

/** The tier level of a tier column; for any other column, how many tiers lie before it. */
export function tierRank(cols: readonly ColumnRecord[], id: string): number {
  let rank = 0;
  for (const c of sortColumns(cols)) {
    if (c.id === id) { return rank; }
    if (c.kind === 'tier') { rank++; }
  }
  return -1;
}

const KINDS: readonly ColumnKind[] = ['tier', 'converters'];
const SORTS: readonly ColumnSort[] = ['workbench', 'category', 'explicit', 'alpha'];
const ROLES: readonly ColumnRole[] = ['primitive', 'semantic', 'component'];
export const COLUMN_WIDTH_RANGE = { min: 100, max: 1000 } as const;

/** The columns in a sidecar, with anything malformed dropped rather than trusted. */
export function normaliseColumns(raw: unknown): ColumnRecord[] {
  if (!Array.isArray(raw)) { return []; }
  const out: ColumnRecord[] = [];
  const ids = new Set<string>();
  let converters = 0;
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) { continue; }
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string' || r.id === '' || ids.has(r.id)) { continue; }
    if (!isPosition(r.position) || !KINDS.includes(r.kind as ColumnKind)) { continue; }
    if (r.kind === 'converters' && ++converters > 1) { continue; }
    ids.add(r.id);
    out.push({
      id: r.id, position: r.position, kind: r.kind as ColumnKind,
      ...(typeof r.title === 'string' && r.title !== '' ? { title: r.title } : {}),
      ...(typeof r.width === 'number' && r.width >= COLUMN_WIDTH_RANGE.min && r.width <= COLUMN_WIDTH_RANGE.max
        ? { width: Math.round(r.width) } : {}),
      ...(r.collapsed === true ? { collapsed: true } : {}),
      ...(SORTS.includes(r.sortMode as ColumnSort) ? { sortMode: r.sortMode as ColumnSort } : {}),
      ...(typeof r.targetPath === 'string' ? { targetPath: r.targetPath } : {}),
      ...(r.kind === 'tier' && ROLES.includes(r.role as ColumnRole) ? { role: r.role as ColumnRole } : {}),
      ...(Array.isArray(r.workbenchOrder) && r.workbenchOrder.every(x => typeof x === 'string')
        ? { workbenchOrder: r.workbenchOrder as string[] } : {}),
    });
  }
  return sortColumns(out);
}

// ── Deriving the list the canvas needs ───────────────────────────────────────

export interface ColumnNeeds {
  /** The fewest tier columns the tokens need (and, on a fresh canvas, the floor of three). */
  minTiers: number;
  /** Titles for tier columns created with no stored record, by rank. */
  tierTitles?: readonly string[];
  /** A column for converter nodes is wanted, placed before this tier when it has to be created. */
  converters?: { beforeTier: number; title: string };
}

/** Id of a column created by derivation, so an unchanged canvas has the same ids every session. */
const derivedTierId = (rank: number) => `tier-${rank + 1}`;
export const CONVERTER_COLUMN_ID = 'converters';

/**
 * The columns to draw: what is stored, plus whatever the data now needs.
 *
 * Tier columns are only ever added, never taken away — a column the user
 * created stays until they merge it. A converter column exists exactly while
 * there are converters to put in it; once it exists, it stays wherever the user
 * left it.
 */
export function reconcileColumns(stored: readonly ColumnRecord[], needs: ColumnNeeds): ColumnRecord[] {
  let cols = sortColumns(stored);
  const used = new Set(cols.map(c => c.id));
  const uniqueId = (wanted: string) => {
    let id = wanted;
    for (let i = 2; used.has(id); i++) { id = `${wanted}-${i}`; }
    used.add(id);
    return id;
  };

  // Tiers: grow to what the data needs.
  let tierCount = cols.filter(c => c.kind === 'tier').length;
  while (tierCount < needs.minTiers) {
    const last = cols[cols.length - 1];
    const title = needs.tierTitles?.[tierCount] ?? `Level ${tierCount}`;
    cols = [...cols, {
      id: uniqueId(derivedTierId(tierCount)), kind: 'tier', title,
      position: positionBetween(last?.position),
    }];
    tierCount++;
  }

  // The converter column.
  const hasConverterCol = cols.some(c => c.kind === 'converters');
  if (needs.converters && !hasConverterCol) {
    const tiers = cols.filter(c => c.kind === 'tier');
    const before = tiers[Math.min(Math.max(needs.converters.beforeTier, 0), tiers.length)];
    const idx = before ? cols.indexOf(before) : cols.length;
    const prev = cols[idx - 1];
    cols = [...cols, {
      id: uniqueId(CONVERTER_COLUMN_ID), kind: 'converters', title: needs.converters.title,
      position: positionBetween(prev?.position, before?.position),
    }];
  } else if (!needs.converters && hasConverterCol) {
    cols = cols.filter(c => c.kind !== 'converters');
  }
  return sortColumns(cols);
}

// ── Changing the list ────────────────────────────────────────────────────────

/** Swap a column with the one next to it. A no-op at either end. */
export function moveColumn(cols: readonly ColumnRecord[], id: string, dir: -1 | 1): ColumnRecord[] {
  const sorted = sortColumns(cols);
  const i = sorted.findIndex(c => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= sorted.length) { return sorted; }
  const a = sorted[i], b = sorted[j];
  return sorted.map(c => (c.id === a.id ? { ...c, position: b.position } : c.id === b.id ? { ...c, position: a.position } : c));
}

/** Add a column immediately before or after `anchorId`, without touching any other column's position. */
export function insertColumn(
  cols: readonly ColumnRecord[], anchorId: string, side: 'before' | 'after',
  record: Omit<ColumnRecord, 'position'>,
): ColumnRecord[] {
  const sorted = sortColumns(cols);
  const i = sorted.findIndex(c => c.id === anchorId);
  if (i < 0) { return sorted; }
  const lo = side === 'before' ? sorted[i - 1] : sorted[i];
  const hi = side === 'before' ? sorted[i]     : sorted[i + 1];
  return sortColumns([...sorted, { ...record, position: positionBetween(lo?.position, hi?.position) }]);
}

export const removeColumn = (cols: readonly ColumnRecord[], id: string): ColumnRecord[] =>
  sortColumns(cols.filter(c => c.id !== id));

/** A copy with one column's fields changed; the list is returned as is when the id is unknown or nothing differs. */
export function patchColumn(
  cols: readonly ColumnRecord[], id: string, patch: Partial<Omit<ColumnRecord, 'id' | 'position' | 'kind'>>,
): ColumnRecord[] {
  const current = cols.find(c => c.id === id);
  if (!current) { return cols as ColumnRecord[]; }
  const next = { ...current, ...patch };
  // An explicit `undefined` clears the field instead of leaving a hole in the sidecar.
  for (const k of Object.keys(next) as Array<keyof ColumnRecord>) { if (next[k] === undefined) { delete next[k]; } }
  const same = (Object.keys(next) as Array<keyof ColumnRecord>).length === (Object.keys(current) as Array<keyof ColumnRecord>).length
    && (Object.keys(next) as Array<keyof ColumnRecord>).every(k => next[k] === current[k]);
  return same ? (cols as ColumnRecord[]) : cols.map(c => (c.id === id ? next : c));
}

/** A fresh id for a column the user creates. Not derived, so it never collides with the derived ones. */
export function newColumnId(taken: ReadonlySet<string>, random: () => number = Math.random): string {
  for (;;) {
    const id = `col-${Math.floor(random() * 36 ** 5).toString(36).padStart(5, '0')}`;
    if (!taken.has(id)) { return id; }
  }
}
