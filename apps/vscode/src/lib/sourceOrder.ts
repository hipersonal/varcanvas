// Source order (VAR-191): where each token sits in the files, as two numbers —
// the position of its file in the load order, and its position in that file.
//
// The host knows both (the parser walks the declarations; the file order is
// derived and may be overridden by the sidecar), so it computes the key and the
// webview only sorts by it. The load order is final only after the saved order
// has been applied, which is why this runs on the finished graph rather than in
// the parsers.

import type { TokenEntry, TokenGraph } from './../tokenParser';

/**
 * Stamp each token with the load-order position of its declaring file — the members of
 * a set too, so a set can be placed in the file it is declared in (VAR-127).
 */
export function withSourcePositions(graph: TokenGraph): TokenGraph {
  const order = graph.fileOrder ?? graph.files;
  if (!order || order.length === 0) { return graph; }
  const position = new Map(order.map((file, i) => [file, i] as const));
  // A file the order does not list loads after every file that it does.
  const stamp = (t: TokenEntry): TokenEntry => ({ ...t, fileIndex: position.get(t.file) ?? order.length });
  return {
    ...graph,
    tokens: graph.tokens.map(stamp),
    collections: graph.collections.map(c => ({ ...c, tokens: c.tokens.map(stamp) })),
  };
}

/**
 * Compare two tokens by source position. A token with no position (a scratch
 * token, a reader that gave none) sorts after those that have one, and equal
 * keys compare equal so a stable sort keeps the order they arrived in.
 */
export function bySourcePosition(
  a: Pick<TokenEntry, 'fileIndex' | 'declIndex'>,
  b: Pick<TokenEntry, 'fileIndex' | 'declIndex'>,
): number {
  const hasA = a.fileIndex !== undefined && a.declIndex !== undefined;
  const hasB = b.fileIndex !== undefined && b.declIndex !== undefined;
  if (!hasA || !hasB) { return hasA === hasB ? 0 : hasA ? -1 : 1; }
  return a.fileIndex! - b.fileIndex! || a.declIndex! - b.declIndex!;
}
