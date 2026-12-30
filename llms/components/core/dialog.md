# Dialog

Accessible Dialog (alias: modal) with JS transitions, focus restore, and Escape

## Installation

```bash
# Install dialog (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add dialog

# Inspect exports and snippet without writing files
npx liveviewjs info dialog

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-dialog)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `dialog` |
| **Category** | Core UI |
| **Copied File** | `dialog.tsx` |
| **Aliases** | `modal` |
| **Dependencies** | `cn` |
| **Exports** | `showDialog`, `hideDialog`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription`, `Dialog`, `Modal`, `showModal`, `hideModal` |

## Usage

```tsx
import { JS } from "liveviewjs";
import { Button, Dialog, hideDialog, showDialog } from "../components/ui";

<Button phx-click={showDialog("confirm-dialog")}>Open Dialog</Button>
<Dialog
  id="confirm-dialog"
  title="Delete snapshot?"
  description="This action cannot be undone."
  footer={
    <>
      <Button variant="outline" phx-click={hideDialog("confirm-dialog")}>Cancel</Button>
      <Button variant="destructive" phx-click={hideDialog("confirm-dialog", new JS().push("delete"))}>
        Delete
      </Button>
    </>
  }
>
  <p>Snapshot data will be removed permanently.</p>
</Dialog>
```

## Notes

- **`Dialog`** — Accessible Dialog powered by LiveViewJS `JS` commands (zero roundtrip open/close, focus push/pop, Escape key, and overlay click-away).

## Props & Types

### `ModalProps`

```ts
export type ModalProps = DialogProps;
```

### `DialogProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `title` | `string` | No |
| `description` | `string` | No |
| `show` | `boolean` | No |
| `showCloseButton` | `boolean` | No |
| `onCancel` | `JS` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |
| `footer` | `JSXChild` | No |
