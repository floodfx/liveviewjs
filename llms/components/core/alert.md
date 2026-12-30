# Alert

Alert banners and FlashGroup with instant JS.hide dismiss

## Installation

```bash
# Install alert (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add alert

# Inspect exports and snippet without writing files
npx liveviewjs info alert

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-alert)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `alert` |
| **Category** | Core UI |
| **Copied File** | `alert.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `alertVariants`, `Alert`, `AlertTitle`, `AlertDescription`, `FlashGroup` |

## Usage

```tsx
import { Alert, AlertDescription, AlertTitle, FlashGroup } from "../components/ui";

<Alert>
  <AlertTitle>Heads up</AlertTitle>
  <AlertDescription><p>Tokens live in theme.css.</p></AlertDescription>
</Alert>
<FlashGroup flash={ctx.flash} />
```

## Notes

- **`Alert`** — Callout banner supporting `default` and `destructive` variants.
- **`FlashGroup`** — Dismissible FlashGroup built on Alert with instant `JS.hide` dismissal and server `lv:clear-flash` (or custom `clearEvent`).

## Props & Types

### `AlertVariant`

```ts
export type AlertVariant = "default" | "destructive";
```

### `AlertProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `variant` | `AlertVariant` | No |
| `children` | `JSXChild` | No |

### `FlashGroupProps`

| Prop | Type | Required |
| --- | --- | --- |
| `flash` | `Record<string, string \| undefined>` | No |
| `clearEvent` | `string` | No |
| `class` | `string` | No |
