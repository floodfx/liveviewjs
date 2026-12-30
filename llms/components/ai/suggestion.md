# Suggestion

Quick-reply and follow-up prompt suggestion pills (alias: suggestions)

## Installation

```bash
# Install suggestion (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add suggestion

# Inspect exports and snippet without writing files
npx liveviewjs info suggestion

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-suggestion)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `suggestion` |
| **Category** | AI & Agent |
| **Copied File** | `suggestion.tsx` |
| **Aliases** | `suggestions` |
| **Dependencies** | `cn` |
| **Exports** | `Suggestions`, `Suggestion` |

## Usage

```tsx
import { Suggestion, Suggestions } from "../components/ui";

<Suggestions>
  <Suggestion prompt="Summarize errors" phx-click="quick-prompt">Summarize errors</Suggestion>
  <Suggestion prompt="Audit slow queries" phx-click="quick-prompt">Audit slow queries</Suggestion>
</Suggestions>
```

## Notes

- **`Suggestions`** — Wrapping row of quick-reply or follow-up prompt suggestion pills.

## Props & Types

### `SuggestionProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `prompt` | `string` | No |
| `"phx-click"` | `PhxEventAttr` | No |
| `children` | `JSXChild` | No |
