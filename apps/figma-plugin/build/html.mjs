// Turning Vite's UI output into the one HTML file a Figma plugin ships.
//
// Figma loads `ui` as a single document: it cannot fetch a sibling script or
// stylesheet, and a Community plugin that declares no network access must not
// try. So the script and the stylesheet go inside the HTML, and what is left
// is checked to make sure nothing still points outside it.

const escapeScript = (js) => js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const escapeStyle  = (css) => css.replace(/<\/(style)/gi, '<\\/$1');

/**
 * Inline the `<script src>` and `<link rel="stylesheet">` that Vite emitted.
 * `read` returns the text of a file by the URL the HTML used for it.
 *
 * The script goes at the end of `<body>` as a classic script: the bundle is an
 * IIFE, and it has to run after `#root` exists.
 */
export function inlineHtml(html, read) {
  const scripts = [];
  let out = html.replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>\s*/gi, (_m, src) => {
    scripts.push(read(src));
    return '';
  });
  out = out.replace(/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']([^"']+)["'][^>]*>\s*/gi, (_m, href) =>
    `<style>${escapeStyle(read(href))}</style>\n`);
  out = out.replace(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']stylesheet["'][^>]*>\s*/gi, (_m, href) =>
    `<style>${escapeStyle(read(href))}</style>\n`);
  // Fonts and modulepreload hints point at files that no longer exist beside the HTML.
  out = out.replace(/<link\b[^>]*\brel=["']modulepreload["'][^>]*>\s*/gi, '');
  const body = scripts.map(js => `<script>${escapeScript(js)}</script>`).join('\n');
  // A function, not a string: the bundle is full of `$&` and `$'`, which a replacement string would expand.
  return out.includes('</body>') ? out.replace('</body>', () => `${body}\n</body>`) : out + body;
}

/**
 * Everything in the HTML that would make the browser load something. Returns
 * a list of problems, empty when the file stands on its own. Text inside the
 * inlined script (error-message URLs, SVG namespaces) is not a load and is not looked at.
 */
export function findExternalReferences(html) {
  const problems = [];
  const markup = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, m => m.match(/<script\b[^>]*>/i)[0] + '</script>')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, m => `<style>${m.slice(m.indexOf('>') + 1, -8)}</style>`);

  for (const m of markup.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) { problems.push(`script src ${m[1]}`); }
  for (const m of markup.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["']/gi))   { problems.push(`link href ${m[1]}`); }
  for (const m of markup.matchAll(/<(?:img|source|iframe|video|audio)\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
    if (!m[1].startsWith('data:')) { problems.push(`src ${m[1]}`); }
  }
  for (const m of markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = m[1];
    for (const u of css.matchAll(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi)) {
      if (!/^(data:|#)/i.test(u[2])) { problems.push(`css url(${u[2].slice(0, 60)})`); }
    }
    for (const u of css.matchAll(/@import\s+(?:url\()?["']?([^"');\s]+)/gi)) { problems.push(`css @import ${u[1]}`); }
  }
  return problems;
}
