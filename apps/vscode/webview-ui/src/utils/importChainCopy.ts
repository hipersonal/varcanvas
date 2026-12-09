// Copy for the @import chains drawn between file groups (VAR-172).

const file = (path: string) => path.split('/').pop() ?? path;

export const importChainCopy = {
  /** The toolbar toggle. */
  toggle:      'Show @import chains',
  /** The toggle when there is nothing it could draw. */
  unavailable: 'Show @import chains (none between the files grouped on the canvas)',
  /** A line's tooltip: who pulls in whom, through which files, and on what terms. */
  line: (from: string, to: string, via: readonly string[], layer?: string, conditions?: string) => {
    const parts = [`${file(from)} imports ${file(to)}`];
    if (via.length > 0) { parts.push(`by way of ${via.map(file).join(', then ')}`); }
    if (layer !== undefined) { parts.push(layer ? `into layer ${layer}` : 'into an anonymous layer'); }
    if (conditions) { parts.push(`only for ${conditions}`); }
    return parts.join(', ');
  },
} as const;
