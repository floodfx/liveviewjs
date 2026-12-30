# Textarea

Multi-line Textarea and TextareaField with optional character count

## Installation

```bash
# Install textarea (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add textarea

# Inspect exports and snippet without writing files
npx liveviewjs info textarea

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-textarea)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `textarea` |
| **Category** | Core UI |
| **Copied File** | `textarea.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn`, `label`, `input` |
| **Exports** | `Textarea`, `TextareaField` |

## Usage

```tsx
import { TextareaField } from "../components/ui";

<form novalidate phx-change="update-notes">
  <TextareaField
    id="release-notes"
    name="notes"
    label="Release notes"
    value={ctx.notes}
    maxLength={140}
    showCount
    error={ctx.notesError}
  />
</form>
```

## Notes

- **`Textarea`** — Multi-line Textarea styled with Tailwind v4 semantic tokens. Note: HTML `&lt;textarea&gt;` renders its initial text as child content rather than a `value` attribute, which this component handles automatically.
- **`TextareaField`** — Labeled multi-line textarea field with optional character counter and server error. Pair with `&lt;form novalidate phx-change="..."&gt;` for server-driven validation.

## Props & Types

### `TextareaProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | No |
| `name` | `string` | No |
| `value` | `string` | No |
| `placeholder` | `string` | No |
| `rows` | `number` | No |
| `maxLength` | `number` | No |
| `required` | `boolean` | No |

### `TextareaFieldProps`

Extends `TextareaProps`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `name` | `string` | Yes |
| `label` | `string` | No |
| `description` | `string` | No |
| `error` | `string \| null` | No |
| `showCount` | `boolean` | No |
