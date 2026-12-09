// Copy for following a reference from the preview panel to its token on the canvas.

export const referenceLink = {
  /** The button's tooltip. */
  title:    (name: string) => `Show ${name.replace(/^--/, '')} on the canvas`,
  /** The token has no card in view — a filter, a variant or hidden ghosts. */
  notShown: (name: string) => `${name.replace(/^--/, '')} isn't on the canvas right now. A filter or variant may be hiding it.`,
} as const;

/** The preview panel's link chain: where a value comes from, and what takes it (see utils/linkChain.ts). */
export const linkChainCopy = {
  label:     'Link chain',
  /** Under the label: how long the chain is each way. */
  summary:   (up: number, down: number) => [
    up > 0 ? `${up} ${up === 1 ? 'link' : 'links'} up` : 'Holds its own value',
    down > 0 ? `${down} ${down === 1 ? 'variable takes' : 'variables take'} its value` : 'nothing takes its value',
  ].join(' · '),
  /** The row of the token the panel is about. */
  here:      'This one',
  /** A row's tooltip, by where it is in the chain. */
  from:      (name: string) => `Takes its value from ${name.replace(/^--/, '')}`,
  to:        (name: string) => `${name.replace(/^--/, '')} takes its value from this one`,
  /** A link to a token that is not in the graph (deleted, or in a library that is not loaded). */
  missing:   (name: string) => `${name.replace(/^--/, '')} is not in the file`,
  more:      (n: number) => `+${n} more`,
} as const;
