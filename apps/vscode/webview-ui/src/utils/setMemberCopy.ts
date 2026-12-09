// The actions on a set member in the panel's member list, in one place.

export const setMemberCopy = {
  delete:     (name: string) => `Delete ${name}`,
  deleteHint: (name: string) => `Delete ${name}. Tokens that use it keep its value, written in.`,
  unlink:     (name: string) => `Unlink ${name}`,
  unlinkHint: (name: string) => `Take ${name} out of the set. It moves under the set as a token of its own.`,
} as const;
