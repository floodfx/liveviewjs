# Conversation

Scrollable conversation shell with empty state and scroll button

## Installation

```bash
# Install conversation (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add conversation

# Inspect exports and snippet without writing files
npx liveviewjs info conversation

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-conversation)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `conversation` |
| **Category** | AI & Agent |
| **Copied File** | `conversation.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Conversation`, `ConversationContent`, `ConversationEmptyState`, `ConversationScrollButton` |

## Usage

```tsx
import { Conversation, ConversationContent, Message, MessageContent } from "../components/ui";

<Conversation>
  <ConversationContent>
    <Message role="user"><MessageContent>Hello!</MessageContent></Message>
    <Message role="assistant"><MessageContent>How can I help?</MessageContent></Message>
  </ConversationContent>
</Conversation>
```

## Notes

- **`Conversation`** — Scrollable conversation shell for multi-turn agent chats.

## Props & Types

### `ConversationEmptyStateProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `icon` | `JSXChild` | No |
| `title` | `string` | No |
| `description` | `string` | No |
| `children` | `JSXChild` | No |
