# Label

Accessible form Label

## Installation

```bash
# Install label (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add label

# Inspect exports and snippet without writing files
npx liveviewjs info label

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-input)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `label` |
| **Category** | Core UI |
| **Copied File** | `label.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Label` |

## Usage

```tsx
import { Label } from "../components/ui";

<Label for="email" required>Email</Label>
```

## Notes

- **`Label`** — Accessible form label with optional required indicator.

## Props & Types

### `LabelProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `for` | `string` | No |
| `required` | `boolean` | No |
| `children` | `JSXChild` | No |
