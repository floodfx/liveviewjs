# Checkbox

Accessible Checkbox backed by native input[type='checkbox']

## Installation

```bash
# Install checkbox (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add checkbox

# Inspect exports and snippet without writing files
npx liveviewjs info checkbox

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-checkbox)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `checkbox` |
| **Category** | Core UI |
| **Copied File** | `checkbox.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn`, `label` |
| **Exports** | `Checkbox` |

## Usage

```tsx
import { Checkbox } from "../components/ui";

<Checkbox
  id="terms"
  name="terms"
  checked={ctx.acceptedTerms}
  label="Accept terms of service"
  description="Required to create a workspace."
  phx-click="toggle-terms"
/>
```

## Notes

- **`Checkbox`** — Accessible Checkbox built on a native `&lt;input type="checkbox"&gt;` so it works seamlessly in `&lt;form phx-change / phx-submit&gt;`, with keyboard navigation, and with standalone `phx-click`.

## Props & Types

### `CheckboxProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `name` | `string` | No |
| `value` | `string` | No |
| `checked` | `boolean` | No |
| `label` | `string` | No |
| `description` | `string` | No |
| `"phx-click"` | `PhxEventAttr` | No |
