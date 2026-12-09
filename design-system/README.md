# Design System Overview

This directory contains the complete design system for var(anvas, organized according to DTCG 2025.10 best practices.

## Quick Navigation

- **[tokens/](./tokens/)** – Design token definitions
  - Organized by: primitives → semantic → themes
- **[tokens/README.md](./tokens/README.md)** – Full token documentation
- **[tokens.config.json](./tokens.config.json)** – Token processing configuration

## Key Features

✨ **Well-Organized**
- Primitives: raw design values
- Semantic: application-specific tokens with primitive references
- Themes: light/dark mode support with easy extension

📋 **Comprehensive Coverage**
- Color scales (brand, neutral, semantic)
- Spacing systems (Fibonacci + Power-of-2)
- Sizing (border-radius, stroke-width, layout)
- Shadows and borders
- Component-specific tokens

🔗 **Proper References**
- All semantic tokens reference primitives
- Theme overrides reference base tokens
- Clear token dependency chain

## Getting Started

1. **View the structure**: `ls -la tokens/`
2. **Read the guide**: Open `tokens/README.md`
3. **Add new tokens**: Follow the patterns in existing files
4. **Validate tokens**: Use Tokens Studio CLI

## Next Steps

- [ ] Implement typography tokens (see `tokens/primitives/typography/README.md`)
- [ ] Implement semantic spacing tokens (see `tokens/semantic/spacing/README.md`)
- [ ] Set up token export pipeline (CSS, JS, JSON)
- [ ] Integrate with Figma variables (via Code Connect)
- [ ] Document theme switching implementation
