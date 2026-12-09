// Figma tells the UI which theme it is in by putting a class on <html>
// (`themeColors: true` in showUI). The design system switches on a
// `data-theme` attribute, so the one is mapped onto the other.

import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

export const themeFromClasses = (classList: { contains(name: string): boolean }): Theme =>
  classList.contains('figma-dark') ? 'dark' : 'light';

export function useFigmaTheme(): Theme {
  const root = document.documentElement;
  const [theme, setTheme] = useState<Theme>(() => themeFromClasses(root.classList));
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(themeFromClasses(root.classList)));
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [root]);
  return theme;
}
