# var(anvas

See your design tokens as a canvas, and edit them there. var(anvas reads the tokens in your repository, draws a card for each one and a line for each reference, and writes every edit back to the file it came from.

It is free, with every feature, and open source so you can read what an extension that edits your files does before you install it.

| Path | What it is |
| --- | --- |
| [`apps/vscode`](apps/vscode) | The VS Code extension (also runs in Cursor and other editors built on VS Code). The extension host is in `src/`, the canvas in `webview-ui/`. |
| [`apps/figma-plugin`](apps/figma-plugin) | The same canvas on Figma Variables. In development; see its [README](apps/figma-plugin/README.md). |
| [`design-system`](design-system) | var(anvas's own design tokens (DTCG JSON), compiled by Style Dictionary into the CSS both apps use. |

## Install

Search for **var(anvas** in the Extensions view of VS Code, or install a `.vsix` from the [releases](https://github.com/hipersonal/varcanvas/releases) with **Extensions: Install from VSIX…**.

## Build from source

You need **Node 22** or later and npm 10 or later. The repository has three separate installs (the root workspace, the webview and the Figma plugin); one command runs all three:

```bash
npm run setup
```

Then:

```bash
npm run compile          # extension host (TypeScript)
npm run build-webview    # design tokens, then the canvas bundle
npm test                 # extension, webview and Figma plugin tests
npm run package          # bumps the patch version and writes apps/vscode/varcanvas.vsix
```

To run the extension from source, open this folder in VS Code and press **F5** (**Run var(anvas**). It compiles first and opens a second window with the extension loaded.

The Figma plugin builds with `npm run build:figma`; load `apps/figma-plugin/dist/manifest.json` in Figma Desktop under **Plugins > Development > Import plugin from manifest**.

## Privacy

The extension makes no network requests and collects no telemetry. It reads token files in your workspace and writes edits back to them through VS Code, so every change shows in your editor and in Git. It keeps its own layout in one file at the root of your workspace, `varcanvas.meta.json`, which holds no token values.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, follow [SECURITY.md](SECURITY.md) rather than opening an issue.

## License

[MIT](LICENSE.txt). The bundled JetBrains Mono font is under the [SIL Open Font License](apps/vscode/webview-ui/public/fonts/OFL.txt).
