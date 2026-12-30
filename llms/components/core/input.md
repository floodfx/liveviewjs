# Input

Text Input plus FieldDescription, FieldError, and TextField helpers

## Installation

```bash
# Install input (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add input

# Inspect exports and snippet without writing files
npx liveviewjs info input

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-input)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `input` |
| **Category** | Core UI |
| **Copied File** | `input.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn`, `label` |
| **Exports** | `Input`, `FieldDescription`, `FieldError`, `TextField` |

## Usage

```tsx
import { Button, TextField } from "../components/ui";

<form novalidate phx-change="validate" phx-submit="submit" class="grid gap-3">
  <TextField
    id="invite-email"
    name="email"
    type="email"
    label="Invite teammate"
    placeholder="ada@liveviewjs.com"
    value={ctx.email}
    error={ctx.emailError}
  />
  <Button type="submit" size="sm">Send Invite</Button>
</form>
```

## Notes

- **`TextField`** — Labeled input field with description and server-side error display. Pair with `&lt;form novalidate phx-change="validate" phx-submit="submit"&gt;`.

## Props & Types

### `InputProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | No |
| `name` | `string` | No |
| `type` | `string` | No |
| `value` | `string \| number` | No |
| `placeholder` | `string` | No |
| `required` | `boolean` | No |

### `TextFieldProps`

Extends `InputProps`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `name` | `string` | Yes |
| `label` | `string` | No |
| `description` | `string` | No |
| `error` | `string \| null` | No |
