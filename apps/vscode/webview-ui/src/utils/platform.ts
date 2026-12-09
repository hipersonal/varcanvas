/** Mac reads Cmd, everything else Ctrl — label the shortcut the way the OS does. */
export const MOD_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '')
  ? 'Cmd' : 'Ctrl';
