// A token's link chain: where its value comes from, link by link, down to the token that holds a literal, and
// everything that takes its value from it, directly or through others. What the preview panel draws in place of
// a source file where there is no file (the Figma plugin, VAR-218): a variable's value is an alias or a value.
//
// Pure, and cycle-safe: a loop ends the walk where it closes rather than going round it.

export interface Linked { name: string; refs: readonly string[] }

/** How far up a chain is followed, and how many dependents are listed, before the rest is only counted. */
export const UP_LIMIT = 16;
export const DOWN_LIMIT = 40;

/**
 * Where `name`'s value comes from, nearest first: the token it links to, the one that links to, … the last
 * is the one with a value of its own. Empty when it holds a value itself. A token with several references
 * (a composite) is followed through its first, as its card draws it.
 */
export function upstream(name: string, byName: ReadonlyMap<string, Linked>): string[] {
  const out: string[] = [];
  const seen = new Set([name]);
  for (let at = byName.get(name)?.refs[0]; at && !seen.has(at) && out.length < UP_LIMIT; at = byName.get(at)?.refs[0]) {
    out.push(at);
    seen.add(at);
  }
  return out;
}

export interface Dependent { name: string; depth: number }

/**
 * What takes its value from `name`, as a tree in reading order: each dependent, then what depends on it, one
 * level deeper (`depth` 1 is a direct one). A token reached twice is listed where it is first met.
 */
export function downstream(name: string, tokens: Iterable<Linked>): { rows: Dependent[]; more: number } {
  const children = new Map<string, string[]>();
  for (const t of tokens) {
    for (const ref of new Set(t.refs)) { (children.get(ref) ?? children.set(ref, []).get(ref)!).push(t.name); }
  }
  const rows: Dependent[] = [];
  const seen = new Set([name]);
  let more = 0;
  const walk = (at: string, depth: number) => {
    for (const child of children.get(at) ?? []) {
      if (seen.has(child)) { continue; }
      seen.add(child);
      if (rows.length >= DOWN_LIMIT) { more++; } else { rows.push({ name: child, depth }); }
      walk(child, depth + 1);
    }
  };
  walk(name, 1);
  return { rows, more };
}
