# Prompt Input

Multi-line prompt composer with toolbar and send/stop button (alias: prompt)

## Installation

```bash
# Install prompt-input (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add prompt-input

# Inspect exports and snippet without writing files
npx liveviewjs info prompt-input

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-prompt-input)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `prompt-input` |
| **Category** | AI & Agent |
| **Copied File** | `prompt-input.tsx` |
| **Aliases** | `prompt` |
| **Dependencies** | `cn`, `button` |
| **Exports** | `PromptInput`, `PromptInputTextarea`, `PromptInputToolbar`, `PromptInputSubmit` |

## Usage

```tsx
import { PromptInput, PromptInputSubmit, PromptInputTextarea, PromptInputToolbar } from "../components/ui";

<PromptInput phx-change="draft" phx-submit="send">
  <PromptInputTextarea name="prompt" value={ctx.draft} placeholder="Ask anything..." />
  <PromptInputToolbar>
    <span class="text-xs text-muted-foreground">Ready</span>
    <PromptInputSubmit status={ctx.streaming ? "streaming" : "ready"} stopEvent="stop" />
  </PromptInputToolbar>
</PromptInput>
```

## Notes

- **`PromptInput`** — Multi-line prompt composer shell with toolbar and send/stop submit button.

## Props & Types

### `PromptSubmitStatus`

```ts
export type PromptSubmitStatus = "ready" | "streaming" | "disabled";
```

### `PromptInputProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `"phx-submit"` | `PhxEventAttr` | No |
| `"phx-change"` | `PhxEventAttr` | No |
| `children` | `JSXChild` | No |

### `PromptInputTextareaProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `name` | `string` | No |
| `value` | `string` | No |
| `placeholder` | `string` | No |
| `rows` | `number` | No |

### `PromptInputSubmitProps`

Extends `ButtonProps`.

| Prop | Type | Required |
| --- | --- | --- |
| `status` | `PromptSubmitStatus` | No |
| `stopEvent` | `PhxEventAttr` | No |
| `label` | `string` | No |
| `stopLabel` | `string` | No |
