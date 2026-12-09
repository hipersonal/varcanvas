// Every theme a project switches with a data-theme attribute is a scheme — the
// Variants menu lists it under Schemes whatever it is called.
import { describe, it, expect } from 'vitest';
import { parseCssText } from '../src/lib/cssParse';
import { describeCssThemes, type TokenEntry } from '../src/tokenParser';
import { buildVariants } from '../src/lib/variants';
import { inferJsonThemes } from '../src/lib/themeInference';

async function variantsOf(css: string) {
  const map = new Map<string, TokenEntry>();
  await parseCssText(css, 'a.css', map);
  const { themeInfo, defaultTheme } = describeCssThemes(map);
  const decls = [...map.values()].flatMap(t => [t, ...(t.otherDecls ?? [])]);
  return buildVariants({ themeInfo, defaultTheme, decls });
}

const axisOf = (variants: Awaited<ReturnType<typeof variantsOf>>, id: string) => variants.find(v => v.id === `theme:${id}`)?.axis;

describe('data-theme variants', () => {
  it('lists html[data-theme=\'high-contrast\'] under Schemes', async () => {
    const v = await variantsOf(`:root { --a: 1; }\nhtml[data-theme='high-contrast'] { --a: 2; }`);
    expect(axisOf(v, 'high-contrast')).toBe('scheme');
  });

  it('lists a theme whose name says nothing about light or dark under Schemes too', async () => {
    const v = await variantsOf(`:root { --a: 1; }\n:root[data-theme=sepia] { --a: 2; }\nhtml[data-theme="ocean"] .card { --b: 3; }`);
    expect(axisOf(v, 'sepia')).toBe('scheme');
    expect(axisOf(v, 'ocean')).toBe('scheme');
  });

  it('reads the other theme attributes the same way', async () => {
    const v = await variantsOf(`:root { --a: 1; }\n[data-color-mode="sunset"] { --a: 2; }\n[data-bs-theme="forest"] { --a: 3; }`);
    expect(axisOf(v, 'sunset')).toBe('scheme');
    expect(axisOf(v, 'forest')).toBe('scheme');
  });

  it('lists every one of them, with the default among them', async () => {
    const v = await variantsOf(`:root { --a: 1; }\n[data-theme="dark"] { --a: 2; }\nhtml[data-theme='high-contrast'] { --a: 3; }\n[data-theme="sepia"] { --a: 4; }`);
    expect(v.filter(x => x.axis === 'scheme').map(x => x.id)).toEqual([
      'theme:light', 'theme:dark', 'theme:high-contrast', 'theme:sepia',
    ]);
  });

  it('leaves a brand named by a class on Brands', async () => {
    const v = await variantsOf(`:root { --a: 1; }\n.theme-acme { --a: 2; }\n[data-theme="sepia"] { --a: 3; }`);
    expect(axisOf(v, 'acme')).toBe('brand');
    expect(axisOf(v, 'sepia')).toBe('scheme');
  });

  it('does the same for a JSON build switched by the attribute', () => {
    const [info] = inferJsonThemes([{ id: 'ocean', selector: '[data-theme="ocean"]' }]);
    const v = buildVariants({ themeInfo: [info], decls: [] });
    expect(v[0]).toMatchObject({ id: 'theme:ocean', axis: 'scheme' });
  });
});
