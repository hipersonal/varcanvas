# var(anvas

See your design tokens as a canvas, and edit them there. var(anvas reads the tokens in your repository, draws a card for each one and a line for each reference, and writes every edit back to the file it came from.

Free, with every feature. No account and no license key.

## What it reads

- **CSS custom properties**, including themes and breakpoints written as selectors and media queries.
- **DTCG JSON** compiled by Style Dictionary.

Sass, SCSS and Less are not supported.

## What you can do

- **Audit:** columns follow the real references, so a raw value where a reference should be is easy to see.
- **Automate:** generate color ramps and spacing scales, and keep a dark set the reverse of its light one.
- **Optimize:** rename a token and every `var()` follows, or add a semantic token between two linked ones.

## Start

1. Open the folder that holds your tokens.
2. Run **var(anvas: Open Token Graph** from the Command Palette.
3. Choose where your tokens come from: CSS, or JSON built with Style Dictionary.

## License

MIT. The full text ships with the extension, in `LICENSE.txt`. The source is on [GitHub](https://github.com/hipersonal/varcanvas); report a problem in its [issues](https://github.com/hipersonal/varcanvas/issues).

var(anvas makes no network requests and collects no telemetry.
