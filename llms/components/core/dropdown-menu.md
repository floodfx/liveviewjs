# Dropdown Menu

DropdownMenu (alias: dropdown) with JS.toggle, phx-click-away, and Escape

## Installation

```bash
# Install dropdown-menu (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add dropdown-menu

# Inspect exports and snippet without writing files
npx liveviewjs info dropdown-menu

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-dropdown)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `dropdown-menu` |
| **Category** | Core UI |
| **Copied File** | `dropdown-menu.tsx` |
| **Aliases** | `dropdown` |
| **Dependencies** | `cn`, `button` |
| **Exports** | `toggleDropdownMenu`, `hideDropdownMenu`, `DropdownMenu`, `DropdownMenuLabel`, `DropdownMenuItem`, `DropdownMenuSeparator`, `Dropdown`, `DropdownItem`, `DropdownSeparator`, `toggleDropdown`, `hideDropdown` |

## Usage

```tsx
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "../components/ui";

<DropdownMenu id="actions-menu" label="Actions">
  <DropdownMenuLabel>Workspace</DropdownMenuLabel>
  <DropdownMenuSeparator />
  <DropdownMenuItem dropdownId="actions-menu" phx-click="duplicate">Duplicate</DropdownMenuItem>
  <DropdownMenuItem dropdownId="actions-menu" variant="destructive" phx-click="archive">Archive</DropdownMenuItem>
</DropdownMenu>
```

## Notes

- **`DropdownMenu`** — DropdownMenu powered by LiveViewJS `JS.toggle`, `phx-click-away`, and Escape. Pass `dropdownId=&#123;id&#125;` to `DropdownMenuItem` so selecting an item closes the menu.

## Props & Types

### `DropdownProps`

```ts
export type DropdownProps = DropdownMenuProps;
```

### `DropdownItemProps`

```ts
export type DropdownItemProps = DropdownMenuItemProps;
```

### `DropdownMenuProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `label` | `string` | Yes |
| `align` | `"left" \| "right"` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |

### `DropdownMenuItemProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `dropdownId` | `string` | No |
| `inset` | `boolean` | No |
| `variant` | `"default" \| "destructive"` | No |
| `destructive` | `boolean` | No |
| `"phx-click"` | `PhxEventAttr` | No |
| `children` | `JSXChild` | No |
