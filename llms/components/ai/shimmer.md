# Shimmer

Zero-JS animated shimmer text for active generation states

## Installation

```bash
# Install shimmer (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add shimmer

# Inspect exports and snippet without writing files
npx liveviewjs info shimmer

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-shimmer)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `shimmer` |
| **Category** | AI & Agent |
| **Copied File** | `shimmer.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Shimmer` |

## Usage

```tsx
import { Shimmer } from "../components/ui";

<Shimmer>Searching documentation...</Shimmer>
```

## Notes

- **`Shimmer`** — Subtle animated text highlight signaling active generation or tool activity. Requires zero client JavaScript.

## Props & Types

### `ShimmerProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `children` | `JSXChild` | No |
