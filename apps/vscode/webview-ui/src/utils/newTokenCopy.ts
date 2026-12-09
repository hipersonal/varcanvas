// Copy for creating a token on the canvas.

export const newToken = {
  /** Shown in the name field of a token being created, before anything is typed. */
  namePlaceholder: 'token-name',
  /** The name is already taken by another token. */
  nameTaken: (name: string) => `${name.replace(/^--/, '')} already exists. Choose another name.`,
} as const;
