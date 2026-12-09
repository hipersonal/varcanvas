# Design System Tokens – DTCG 2025.10

A structured, maintainable design token system following the Design Tokens Community Group specification v2025.10.

## Directory Structure

```
design-system/tokens/
├── primitives/          # Base, reusable design values (no references to other tokens)
│   ├── colors/
│   │   ├── brand.json          # Brand color scale (50-700)
│   │   ├── neutral.json        # Neutral/grayscale scale (50-900)
│   │   └── semantic.json       # Success, danger, other primitive colors
│   ├── spacing/
│   │   ├── fibonacci.json      # Fibonacci scale (1, 2, 3, 5, 8, 13, 21, 34, 55)
│   │   └── power-of-two.json   # Power-of-2 scale (1, 2, 4, 8, 16, 32, 64, 128)
│   ├── sizing/
│   │   ├── border-radius.json  # Border radius values
│   │   └── stroke-width.json   # Stroke/border widths
│   ├── borders/
│   │   └── default.json        # Border compound tokens
│   └── shadows/
│       └── default.json        # Shadow definitions
│
├── semantic/            # Application-specific tokens (references primitives)
│   ├── colors/
│   │   ├── background.json     # Background surfaces
│   │   ├── text.json           # Text colors
│   │   ├── border.json         # Semantic borders
│   │   ├── interactive.json    # Buttons, links, interactive elements
│   │   └── component.json      # Component-specific colors (header, sidebar, etc.)
│   ├── spacing/
│   ├── sizing/
│   │   └── layout.json         # Layout dimensions (header height, column width, etc.)
│   ├── typography/
│   └── shadows/
│
└── themes/              # Theme-specific overrides
    ├── light/
    │   └── colors.json         # Light mode color overrides
    └── dark/
        └── colors.json         # Dark mode color overrides
```

## Token Organization Principles

### 1. **Primitives vs. Semantic**

- **Primitives**: Raw, context-agnostic values. Never reference other tokens.
  - Use for: color scales, spacing scales, sizing units
  - Example: `--color-brand-500: #006EFF`

- **Semantic**: Application-context tokens that reference primitives.
  - Use for: button colors, text colors, component backgrounds
  - Example: `--color-background-app: {varcanvas.color.neutral.100}`

### 2. **Naming Convention**

Following DTCG best practices:

```
{category}-{intent/role}-{state/modifier}
```

Examples:
- `color.text.primary` – text, primary role
- `color.background.card-hovered` – background, card, hovered state
- `spacing.fibonacci.8` – spacing, fibonacci scale, value 8px
- `sizing.layout.header-height` – sizing, layout category, header height

### 3. **Color Scale Pattern**

Scales use numeric suffixes (50–900) following Material Design conventions:

```
color.brand.50    → lightest
color.brand.100   → very light
color.brand.500   → core value
color.brand.700   → dark
color.brand.900   → darkest (for contrast)
```

### 4. **Theme Support**

Each theme lives in `themes/{name}/` and overrides only what differs from defaults:

```json
{
  "color": {
    "dark-theme": {
      "neutral": {
        "50": { "$value": "#14171A" },
        "900": { "$value": "#E2E8F0" }
      }
    }
  }
}
```

## Adding New Tokens

### New Primitive Token

1. Identify the category (colors, spacing, sizing, etc.)
2. Add to appropriate primitive file: `primitives/{category}/{subcategory}.json`
3. Use raw `$value` (no references)
4. Include `$description` for context

### New Semantic Token

1. Identify the usage intent (background, text, border, interactive, component)
2. Add to appropriate semantic file: `semantic/{category}/{intent}.json`
3. Reference primitives using `{group.path.to.token}` syntax
4. Document the component or use case in `$description`

### Adding a New Theme

1. Create `themes/{theme-name}/` directory
2. Copy relevant override files
3. Only include tokens that differ from default
4. Update theme selector in your app to activate

## Building & Exporting

Tokens can be transformed into:
- **CSS Custom Properties** (`:root { --token-name: value; }`)
- **JavaScript/TypeScript** (`export const TOKENS = { ... }`)
- **JSON** (for programmatic access)
- **Design tool imports** (Figma, Penpot, etc.)

Use [Tokens Studio CLI](https://tokens.studio/docs/tools/cli) or [Specficiation Schema](https://tokens.studio/schemas/json/draft-2023-07/schema.json) for validation and transformation.

## File Format

Each token file follows the JSON format with W3C DTCG schema:

```json
{
  "$schema": "https://tokens.studio/schemas/json/draft-2023-07/schema.json",
  "varcanvas": {
    "category": {
      "group": {
        "token-name": {
          "$type": "color|dimension|shadow|etc",
          "$value": "#000000|12px|...",
          "$description": "Optional human-readable description"
        }
      }
    }
  }
}
```

## Best Practices

✅ **DO:**
- Keep primitives pure (no cross-references between primitive groups)
- Use semantic tokens for application concerns
- Document why each semantic token exists
- Review color contrast (WCAG AA minimum)
- Version theme files (light/dark are core; others as needed)
- Use consistent spacing scales across categories

❌ **DON'T:**
- Hardcode colors in components (use tokens)
- Create tokens "just in case" (validate real usage first)
- Mix primitives and semantic in same file
- Use ambiguous names like `dark-blue` (prefer `brand-600`)
- Create per-component token files (group by intent instead)

## Validation

Run validation against DTCG schema:

```bash
# Using Tokens Studio CLI
tokens validate --configPath tokens.config.json
```

## Migration Notes

Existing tokens from:
- `webview-ui/src/tokens.css` → Convert to this structure
