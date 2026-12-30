# Radio Group

RadioGroup and RadioGroupItem (alias: radio) for single-choice forms

## Installation

```bash
# Install radio-group (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add radio-group

# Inspect exports and snippet without writing files
npx liveviewjs info radio-group

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-radio-group)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `radio-group` |
| **Category** | Core UI |
| **Copied File** | `radio-group.tsx` |
| **Aliases** | `radio` |
| **Dependencies** | `cn`, `label` |
| **Exports** | `RadioGroup`, `RadioGroupItem` |

## Usage

```tsx
import { RadioGroup, RadioGroupItem } from "../components/ui";

<form phx-change="select-runtime">
  <RadioGroup aria-label="Deployment runtime">
    <RadioGroupItem id="rt-node" name="runtime" value="node" checked={ctx.runtime === "node"} label="Node.js" />
    <RadioGroupItem id="rt-bun" name="runtime" value="bun" checked={ctx.runtime === "bun"} label="Bun" />
  </RadioGroup>
</form>
```

## Notes

- **`RadioGroupItem`** — Accessible RadioGroupItem backed by a native `&lt;input type="radio"&gt;` so form submission, arrow-key navigation, and `phx-change` work out of the box.

## Props & Types

### `RadioGroupProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `children` | `JSXChild` | No |

### `RadioGroupItemProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `name` | `string` | Yes |
| `value` | `string` | Yes |
| `checked` | `boolean` | No |
| `label` | `string` | No |
| `description` | `string` | No |
