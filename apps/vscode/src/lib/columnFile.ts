// Which file a new token goes into, for the column it was asked for in. Pure — no Node modules —
// so the webview can offer the same default the extension would pick.

/**
 * The folder a file lives in, workspace-relative and slash-prefixed —
 * `design-system/tokens/primitives/color.json` → `/design-system/tokens/primitives`.
 * A root-level file (no folder) is `/`.
 *
 * Must stay identical to `webview-ui/src/utils/filePath.ts`'s `folderPath`: the
 * webview sends back exactly what that one produced (VAR-81's columnTargetPath
 * dropdown), and this side has to recognise the same string as a match. Kept
 * as a duplicate rather than a shared import because the two are separate
 * TypeScript projects.
 */
export function folderPath(file: string): string {
  const idx = file.lastIndexOf('/');
  return idx === -1 ? '/' : `/${file.slice(0, idx)}`;
}

/** The minimum a token needs to carry for {@link pickColumnTargetFile}. */
export interface ColumnFileToken {
  file:  string;
  level: number;
}

/**
 * Which file a new token for `level` should be written into (VAR-126: "new
 * token is created on a random file").
 *
 * 1. An explicit column target folder (VAR-81/VAR-124) wins: the file inside
 *    it that already declares the most tokens, ties broken by whichever sits
 *    later in `fileOrder` (VAR-172) — closer to the end of the cascade, so a
 *    later declaration in the same folder is preferred over an earlier one.
 * 2. Otherwise, "the same file as the token above" (VAR-126's own fallback):
 *    the column's own last token in cascade order.
 * 3. Otherwise — an empty column with no folder set — `undefined`, so the
 *    caller falls back to its workspace-wide heuristic.
 *
 * Pure: the caller resolves `tokens`/`fileOrder` from the graph.
 */
export function pickColumnTargetFile(
  tokens: readonly ColumnFileToken[],
  level: number,
  targetFolder: string | undefined,
  fileOrder: readonly string[],
): string | undefined {
  const rank = (file: string): number => {
    const i = fileOrder.indexOf(file);
    return i === -1 ? -1 : i;
  };

  if (targetFolder) {
    const counts = new Map<string, number>();
    for (const t of tokens) {
      if (folderPath(t.file) !== targetFolder) { continue; }
      counts.set(t.file, (counts.get(t.file) ?? 0) + 1);
    }
    if (counts.size > 0) {
      let best: string | undefined;
      for (const [file, n] of counts) {
        const bestCount = best ? counts.get(best)! : -1;
        if (n > bestCount || (n === bestCount && rank(file) > rank(best!))) { best = file; }
      }
      return best;
    }
    // The folder was chosen from live tokens but none remain in it (the file
    // scope changed since) — fall through to the column's own last file.
  }

  let last: string | undefined;
  for (const t of tokens) {
    if (t.level !== level) { continue; }
    if (!last || rank(t.file) > rank(last)) { last = t.file; }
  }
  return last;
}
