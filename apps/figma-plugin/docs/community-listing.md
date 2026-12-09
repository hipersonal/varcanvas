# Publishing to Figma Community

What the listing needs, and the steps that only a person signed in to Figma can take. The plugin itself is ready: `npm run build` checks the manifest and the built files against the requirements in the [README](../README.md#community-requirements-this-commits-to).

## Before publishing

- [ ] Run the [manual QA checklist](qa-checklist.md) in Figma Desktop on a copy of a real design file.
- [ ] Optional: up to 9 more images or a video for the carousel (1920 × 960).

Ready in [`listing/`](listing):

- **Icon:** `icon-128.png`, 128 × 128, made from the VS Code extension's icon.
- **Cover:** `cover-1920x960.png`, 1920 × 960, in the marketing site's style (brand mark, Rubik and Geist, the site's canvas image). The canvas shown is the shared one, drawn from a CSS project; swap in a capture from Figma if you'd rather show a Figma file.

## Listing copy

**Name:** var(anvas

**Tagline** (up to 100 characters):
> See your Figma variables as a canvas of tokens and the references between them.

**Description:**
> var(anvas draws every variable in the file as a card and every alias as a line, in columns from primitives to semantic to component tokens. See at a glance which values are raw where a reference should be, follow a chain from a component token down to its primitive, and edit names, values and aliases on the canvas.
>
> Every edit is written to the file at once and is one step of Figma's own undo. The plugin makes no network requests and asks for no permissions.
>
> var(anvas is free and open source: https://github.com/hipersonal/varcanvas. It also runs as a VS Code extension on CSS custom properties and DTCG JSON.

**Tags** (up to 12): design tokens, variables, design system, tokens, aliases, audit, color, spacing, theming, dtcg

**Support contact:** https://github.com/hipersonal/varcanvas/issues

**Category:** Design tools

## Publishing

1. `npm run build` in `apps/figma-plugin`.
2. In Figma Desktop: **Plugins > Development > Import plugin from manifest**, and choose `dist/manifest.json`.
3. **Plugins > Development > Manage plugins in development**, then **Publish** on var(anvas. Publish it as **Hipersonal** (the team or profile the listing should belong to), and fill in the copy above.
4. Figma assigns the plugin an **id**. Copy it into `apps/figma-plugin/manifest.json` as `"id"`, then commit it: every later version must be published with the same id.
5. Figma reviews a new plugin before it appears in Community; this usually takes a few days.
