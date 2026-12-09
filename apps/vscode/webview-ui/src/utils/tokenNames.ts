/** `--name-copy`, or `--name-copy-2`, `-3`… — the first one not taken ("Duplicate token"). */
export function uniqueCopyName(name: string, taken: Set<string>): string {
  const base = `${name}-copy`;
  if (!taken.has(base)) { return base; }
  for (let i = 2; ; i++) {
    if (!taken.has(`${base}-${i}`)) { return `${base}-${i}`; }
  }
}
