# Contributing to var(anvas

var(anvas is released under the [MIT license](LICENSE.txt). By contributing you agree that your contribution is licensed under the same terms. Found a security problem? Don't open an issue; follow [SECURITY.md](SECURITY.md).

Set up a working copy by following the [README](README.md#build-from-source).

## Workflow

1. Open an issue first for anything larger than a small fix, so we can agree on the approach.
2. Branch from `main` and keep the change focused: a pull request should do one thing.
3. Commit in the style of the history ([Conventional Commits](https://www.conventionalcommits.org/)), scoped to the area: `feat(webview): …`, `fix(parser): …`, `feat(figma-plugin): …`.
4. Run `npm test` before you push; CI runs the same checks on every pull request.
5. Say what changed and why in the pull request, with a screenshot for anything visual.

## Design system

The UI is styled only through var(anvas's own tokens in [`design-system/tokens`](design-system/tokens): primitives, then semantic, then component tokens. Reuse an existing token before adding one, never hardcode a value a token covers, and run `npm run build-webview` to regenerate the CSS after changing them.
