# Button

Button with variants, sizes, and loading spinner

## Installation

```bash
# Install button (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add button

# Inspect exports and snippet without writing files
npx liveviewjs info button

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-button)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `button` |
| **Category** | Core UI |
| **Copied File** | `button.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `buttonVariants`, `Button` |

## Usage

```tsx
import { Button } from "../components/ui";

<Button phx-click="save">Save</Button>
<Button variant="outline" size="sm">Cancel</Button>
<Button variant="destructive" loading>Deleting</Button>
```

## Notes

- **`Button`** — Action button with variants, sizes, and optional loading spinner.

## Props & Types

### `ButtonVariant`

```ts
export type ButtonVariant = "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
```

### `ButtonSize`

```ts
export type ButtonSize = | "default"
  | "xs"
  | "sm"
  | "md"
  | "lg"
  | "icon"
  | "icon-xs"
  | "icon-sm"
  | "icon-lg";
```

### `ButtonProps`

Extends `Omit<HTMLAttributes, "loading">`.

| Prop | Type | Required |
| --- | --- | --- |
| `variant` | `ButtonVariant` | No |
| `size` | `ButtonSize` | No |
| `loading` | `boolean` | No |
| `type` | `"button" \| "submit" \| "reset"` | No |
| `children` | `JSXChild` | No |
