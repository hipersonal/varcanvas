// A revision of what a file says, as the canvas sees it (VAR-170).
//
// A drop is addressed to lines the canvas saw. If the file has changed since — an
// edit in the editor, another drag, a git checkout — those lines are not where the
// canvas thinks, and writing to them would put the token in the wrong place. So every
// graph carries a fingerprint per file, the drop sends back the ones it was drawn
// from, and the host compares them with a fresh read before it writes anything.
//
// The fingerprint is taken from the parsed tokens, not the raw text: it changes when
// a token is added, removed, renamed, re-valued or moved, which is what a drop depends
// on, and not for a comment or a blank line, which it does not.

import type { TokenEntry } from '../tokenParser';

/** DJB2 over `text`, in base 36: short, and plenty to tell two states of one file apart. */
export function hashText(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) { h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; }
  return h.toString(36);
}

/** The file a token is written in: its source JSON file in a JSON project, else its CSS file. */
const fileOf = (t: Pick<TokenEntry, 'file'> & { jsonFile?: string }) => t.jsonFile ?? t.file;

/** One fingerprint per file that holds a token, keyed by workspace-relative path. */
export function fileRevsOf(tokens: ReadonlyArray<TokenEntry & { jsonFile?: string }>): Record<string, string> {
  const byFile = new Map<string, string[]>();
  for (const t of tokens) {
    const lines = byFile.get(fileOf(t)) ?? [];
    lines.push(`${t.declIndex ?? ''}\u0000${t.name}\u0000${t.selector ?? ''}\u0000${t.theme ?? ''}\u0000${t.rawValue}`);
    byFile.set(fileOf(t), lines);
  }
  const out: Record<string, string> = {};
  for (const [file, lines] of byFile) { out[file] = hashText(lines.sort().join('\u0001')); }
  return out;
}

/**
 * Whether a drop was drawn from files that have since changed: any file it depends on whose
 * fingerprint the canvas did not send, or that no longer matches. A file the canvas did not
 * know of counts as changed, since it cannot have been looked at.
 */
export function staleFiles(
  sent: Readonly<Record<string, unknown>>, current: Readonly<Record<string, string>>, files: readonly string[],
): string[] {
  return files.filter(f => sent[f] === undefined || sent[f] !== current[f]);
}
