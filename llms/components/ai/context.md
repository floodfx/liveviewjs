# Context

Compact context-window token usage meter with collapsible breakdown

## Installation

```bash
# Install context (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add context

# Inspect exports and snippet without writing files
npx liveviewjs info context

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-context)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `context` |
| **Category** | AI & Agent |
| **Copied File** | `context.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Context` |

## Usage

```tsx
import { Context } from "../components/ui";

<Context id="ctx-meter" usedTokens={82000} maxTokens={128000} inputTokens={68000} outputTokens={14000} />
```

## Notes

- **`Context`** — Compact context-window token usage meter with optional collapsible breakdown.

## Props & Types

### `ContextProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | No |
| `usedTokens` | `number` | Yes |
| `maxTokens` | `number` | Yes |
| `inputTokens` | `number` | No |
| `outputTokens` | `number` | No |
| `cachedTokens` | `number` | No |
| `label` | `string` | No |
| `class` | `string` | No |
