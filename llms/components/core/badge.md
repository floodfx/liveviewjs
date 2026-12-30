# Badge

Status and tag pill badges

## Installation

```bash
# Install badge (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add badge

# Inspect exports and snippet without writing files
npx liveviewjs info badge

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-badge)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `badge` |
| **Category** | Core UI |
| **Copied File** | `badge.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `badgeVariants`, `Badge` |

## Usage

```tsx
import { Badge } from "../components/ui";

<Badge>Default</Badge>
<Badge variant="secondary">Secondary</Badge>
<Badge variant="outline">Outline</Badge>
<Badge variant="destructive">Error</Badge>
```

## Notes

- **`Badge`** — Status or label pill badge.

## Props & Types

### `BadgeVariant`

```ts
export type BadgeVariant = | "default"
  | "secondary"
  | "destructive"
  | "outline"
  | "ghost"
  | "link";
```

### `BadgeProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `variant` | `BadgeVariant` | No |
| `children` | `JSXChild` | No |
