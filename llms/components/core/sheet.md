# Sheet

Slide-over Sheet (alias: drawer) supporting top, right, bottom, and left sides

## Installation

```bash
# Install sheet (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add sheet

# Inspect exports and snippet without writing files
npx liveviewjs info sheet

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-sheet)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `sheet` |
| **Category** | Core UI |
| **Copied File** | `sheet.tsx` |
| **Aliases** | `drawer` |
| **Dependencies** | `cn` |
| **Exports** | `showSheet`, `hideSheet`, `SheetHeader`, `SheetFooter`, `SheetTitle`, `SheetDescription`, `Sheet`, `Drawer`, `showDrawer`, `hideDrawer` |

## Usage

```tsx
import { Button, Sheet, hideSheet, showSheet } from "../components/ui";

<Button phx-click={showSheet("nav-sheet", "left")}>Open Left</Button>
<Sheet
  id="nav-sheet"
  side="left"
  title="Navigation"
  footer={<Button variant="outline" phx-click={hideSheet("nav-sheet", "left")}>Close</Button>}
>
  <p>Supports top, right, bottom, and left sides.</p>
</Sheet>
```

## Notes

- **`Sheet`** — Slide-over Sheet / Drawer powered by LiveViewJS `JS` commands. Supports all four sides: `"top" | "right" | "bottom" | "left"`.

## Props & Types

### `SheetSide`

```ts
export type SheetSide = "top" | "right" | "bottom" | "left";
```

### `DrawerSide`

```ts
export type DrawerSide = SheetSide;
```

### `DrawerProps`

```ts
export type DrawerProps = SheetProps;
```

### `SheetProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `side` | `SheetSide` | No |
| `title` | `string` | No |
| `description` | `string` | No |
| `show` | `boolean` | No |
| `showCloseButton` | `boolean` | No |
| `onCancel` | `JS` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |
| `footer` | `JSXChild` | No |
