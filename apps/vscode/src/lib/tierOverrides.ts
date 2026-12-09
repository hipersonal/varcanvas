// Tier overrides: the columns the user has pinned tokens to.
//
// Two layers: the ones a token file carries (DTCG `$extensions`) and the ones
// the panel remembers in the sidecar. The panel's win. Pure: no vscode, no fs.

/**
 * Both layers as one record, the panel's on top.
 *
 * The canvas decides whether a token is pinned by looking its name up in the
 * graph's `tierOverrides`. Leave the panel's out and a token the user dropped
 * into a column reads as merely sitting at that depth, so it is re-placed by
 * its role and thrown out of the column that was meant to hold it.
 */
export function mergeTierOverrides(
  fromFiles: Readonly<Record<string, number>> | undefined,
  fromPanel: ReadonlyMap<string, number>,
): Record<string, number> {
  return { ...(fromFiles ?? {}), ...Object.fromEntries(fromPanel) };
}

/**
 * A set (collection card) after the overrides: its members take their pinned
 * levels, and the card sits at the lowest of them — the same rule a manual
 * collection uses. A set none of whose members is pinned is handed back as is.
 *
 * Without this a set the user dragged to another column keeps the column it was
 * detected in: its members move, the card does not.
 */
export function applyOverridesToSet<
  C extends { level: number; tokens: Array<{ name: string; level: number }> },
>(set: C, overrides: Readonly<Record<string, number>>): C {
  if (!set.tokens.some(t => overrides[t.name] !== undefined)) { return set; }
  const tokens = set.tokens.map(t => (overrides[t.name] !== undefined ? { ...t, level: overrides[t.name] } : t));
  return { ...set, tokens, level: Math.min(...tokens.map(t => t.level)) };
}
