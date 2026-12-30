# Message

User, assistant, and system turn wrappers with action toolbar

## Installation

```bash
# Install message (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add message

# Inspect exports and snippet without writing files
npx liveviewjs info message

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-message)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `message` |
| **Category** | AI & Agent |
| **Copied File** | `message.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Message`, `MessageContent`, `MessageActions`, `MessageAction` |

## Usage

```tsx
import { Message, MessageAction, MessageActions, MessageContent } from "../components/ui";

<Message role="assistant">
  <MessageContent>APAC revenue dipped 6.8% QoQ.</MessageContent>
  <MessageActions>
    <MessageAction phx-click="retry">Retry</MessageAction>
  </MessageActions>
</Message>
```

## Notes

- **`Message`** — Turn wrapper for `user`, `assistant`, or `system` messages. User turns align right inside a compact pill; assistant turns sit cleanly on the canvas.

## Props & Types

### `MessageRole`

```ts
export type MessageRole = "user" | "assistant" | "system";
```

### `MessageProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `role` | `MessageRole` | Yes |
| `children` | `JSXChild` | No |
