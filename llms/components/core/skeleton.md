# Skeleton

Animated pulse loading placeholder

## Installation

```bash
# Install skeleton (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add skeleton

# Inspect exports and snippet without writing files
npx liveviewjs info skeleton

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-skeleton)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `skeleton` |
| **Category** | Core UI |
| **Copied File** | `skeleton.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Skeleton` |

## Usage

```tsx
import { Skeleton } from "../components/ui";

<div class="flex items-center gap-3">
  <Skeleton class="size-10 rounded-full" />
  <Skeleton class="h-4 w-40" />
</div>
```

## Notes

- **`Skeleton`** — Animated pulse placeholder for loading states.

## Props & Types

### `SkeletonProps`

Extends `HTMLAttributes`.

No additional props beyond `HTMLAttributes`.
