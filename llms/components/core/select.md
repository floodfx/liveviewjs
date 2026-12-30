# Select

Styled native Select and SelectField with options and optgroup support

## Installation

```bash
# Install select (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add select

# Inspect exports and snippet without writing files
npx liveviewjs info select

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-select)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `select` |
| **Category** | Core UI |
| **Copied File** | `select.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn`, `label`, `input` |
| **Exports** | `Select`, `SelectField` |

## Usage

```tsx
import { SelectField } from "../components/ui";

<form phx-change="select-region">
  <SelectField
    id="deploy-region"
    name="region"
    label="Primary region"
    value={ctx.region}
    options={[
      { value: "us-west-2", label: "US West (Oregon)" },
      { value: "eu-central-1", label: "EU Central (Frankfurt)" },
    ]}
  />
</form>
```

## Notes

- **`Select`** — Styled native `&lt;select&gt;` with custom chevron icon, supporting flat `options`, grouped `&lt;optgroup&gt;` `groups`, or custom `&lt;option&gt;` children.
- **`SelectField`** — Labeled native `&lt;select&gt;` field supporting flat `options` or grouped `groups`.

## Props & Types

### `SelectOption`

| Prop | Type | Required |
| --- | --- | --- |
| `value` | `string` | Yes |
| `label` | `string` | Yes |
| `disabled` | `boolean` | No |

### `SelectOptionGroup`

| Prop | Type | Required |
| --- | --- | --- |
| `label` | `string` | Yes |
| `options` | `readonly SelectOption[]` | Yes |

### `SelectProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | No |
| `name` | `string` | No |
| `value` | `string` | No |
| `placeholder` | `string` | No |
| `options` | `readonly SelectOption[]` | No |
| `groups` | `readonly SelectOptionGroup[]` | No |
| `size` | `"default" \| "sm"` | No |
| `required` | `boolean` | No |
| `children` | `JSXChild` | No |

### `SelectFieldProps`

Extends `SelectProps`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `name` | `string` | Yes |
| `label` | `string` | No |
| `description` | `string` | No |
| `error` | `string \| null` | No |
