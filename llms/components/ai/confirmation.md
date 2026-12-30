# Confirmation

Inline human-in-the-loop approval prompt (alias: approval)

## Installation

```bash
# Install confirmation (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add confirmation

# Inspect exports and snippet without writing files
npx liveviewjs info confirmation

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-confirmation)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `confirmation` |
| **Category** | AI & Agent |
| **Copied File** | `confirmation.tsx` |
| **Aliases** | `approval` |
| **Dependencies** | `cn`, `button`, `trace` |
| **Exports** | `ConfirmationTitle`, `ConfirmationDescription`, `ConfirmationActions`, `Confirmation` |

## Usage

```tsx
import { CodeBlock, Confirmation } from "../components/ui";

<Confirmation
  id="confirm-sql"
  title="Run sqlite_query?"
  description="Read-only query awaiting approval."
  state="approval-requested"
  approveEvent="approve-tool"
  denyEvent="deny-tool"
>
  <CodeBlock language="sql" size="sm" variant="dark" wrap>{"SELECT * FROM orders LIMIT 5;"}</CodeBlock>
</Confirmation>
```

## Notes

- **`Confirmation`** — Inline human-in-the-loop approval prompt for agent tool execution. Renders an alert card with **Deny** / **Approve** actions while awaiting confirmation, then collapses into a quiet `TraceLine` once answered.

## Props & Types

### `ConfirmationState`

```ts
export type ConfirmationState = "approval-requested" | "approved" | "denied";
```

### `ConfirmationProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | No |
| `title` | `string` | Yes |
| `description` | `string` | No |
| `state` | `ConfirmationState` | No |
| `approveLabel` | `string` | No |
| `denyLabel` | `string` | No |
| `approveEvent` | `PhxEventAttr` | No |
| `denyEvent` | `PhxEventAttr` | No |
| `approveId` | `string` | No |
| `denyId` | `string` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |
