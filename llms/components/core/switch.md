# Switch

Accessible Switch toggle with data-state and size variants

## Installation

```bash
# Install switch (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add switch

# Inspect exports and snippet without writing files
npx liveviewjs info switch

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-switch)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `switch` |
| **Category** | Core UI |
| **Copied File** | `switch.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn`, `label` |
| **Exports** | `Switch` |

## Usage

```tsx
import { Switch } from "../components/ui";

<Switch
  id="notifications"
  checked={ctx.notifications}
  label="Deploy notifications"
  description="Broadcast release alerts to connected tabs"
  phx-click="toggle-notifications"
/>
```

## Notes

- **`Switch`** — Accessible Switch toggle (`role="switch"`, `aria-checked`, `data-state`, `data-size`).

## Props & Types

### `SwitchProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | No |
| `checked` | `boolean` | Yes |
| `size` | `"sm" \| "default"` | No |
| `label` | `string` | No |
| `description` | `string` | No |
| `"phx-click"` | `PhxEventAttr` | No |
