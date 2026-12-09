import { describe, expect, it } from 'vitest';
import { findExternalReferences, inlineHtml } from '../build/html.mjs';

const files: Record<string, string> = { 'ui.js': 'console.log(1)', 'ui.css': 'body{margin:0}' };
const read = (url: string) => files[url.replace(/^\.?\//, '')];

const VITE_OUTPUT = `<!DOCTYPE html><html><head><title>x</title>
<script type="module" crossorigin src="./ui.js"></script>
<link rel="stylesheet" crossorigin href="./ui.css">
</head><body><div id="root"></div></body></html>`;

describe('inlineHtml', () => {
  const out = inlineHtml(VITE_OUTPUT, read);

  it('puts the stylesheet and the script inside the document', () => {
    expect(out).toContain('<style>body{margin:0}</style>');
    expect(out).toContain('<script>console.log(1)</script>');
    expect(findExternalReferences(out)).toEqual([]);
  });

  it('runs the script after #root exists, as a classic script', () => {
    expect(out.indexOf('<script>')).toBeGreaterThan(out.indexOf('id="root"'));
    expect(out).not.toContain('type="module"');
  });

  it('copies the code exactly, whatever it contains', () => {
    // A replacement string would expand `$&` and `$'` and duplicate the page.
    const tricky = "var a = '$&' + \"$'\" + `$`` + '$1';";
    const html = inlineHtml(VITE_OUTPUT, url => (url.includes('js') ? tricky : 'a{}'));
    expect(html.split(tricky).length - 1).toBe(1);
    expect(html.length).toBeLessThan(VITE_OUTPUT.length + tricky.length + 100);
  });

  it('cannot be broken out of by a closing tag inside the script', () => {
    const html = inlineHtml(VITE_OUTPUT, url => (url.includes('js') ? 'x = "</script><b>"' : 'a{}'));
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });
});

describe('findExternalReferences', () => {
  it('flags every way the browser would load something', () => {
    const problems = findExternalReferences(`<html><head>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">
      <script src="https://cdn.example/x.js"></script>
      <style>@import url("https://x.test/a.css"); a{background:url(https://x.test/i.png)}</style>
      </head><body><img src="/logo.png"></body></html>`);
    expect(problems.join('\n')).toMatch(/link href https:\/\/fonts/);
    expect(problems.join('\n')).toMatch(/script src https:\/\/cdn/);
    expect(problems.join('\n')).toMatch(/css @import/);
    expect(problems.join('\n')).toMatch(/css url\(https:\/\/x\.test\/i\.png/);
    expect(problems.join('\n')).toMatch(/src \/logo\.png/);
  });

  it('lets inline data and anchors through, and ignores URLs inside the script text', () => {
    expect(findExternalReferences(`<style>@font-face{src:url(data:font/woff2;base64,AAAA)} a{fill:url(#g)}</style>
      <img src="data:image/png;base64,AAAA"><script>var u="https://react.dev/errors/1"</script>`)).toEqual([]);
  });
});
