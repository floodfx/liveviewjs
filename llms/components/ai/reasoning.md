# Reasoning

Collapsible chain-of-thought trace row (alias: thinking)

## Installation

```bash
# Install reasoning (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add reasoning

# Inspect exports and snippet without writing files
npx liveviewjs info reasoning

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-reasoning)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `reasoning` |
| **Category** | AI & Agent |
| **Copied File** | `reasoning.tsx` |
| **Aliases** | `thinking` |
| **Dependencies** | `cn`, `trace` |
| **Exports** | `Reasoning` |

## Usage

```tsx
import { Reasoning } from "../components/ui";

<Reasoning id="think-1" steps={msg.thinkingSteps} streaming={msg.status === "streaming"} />
```

## Notes

- **`Reasoning`** — Collapsible chain-of-thought row built on `TraceCollapsible`. Shows a calm pulsing `"Thinking..."` label while streaming, then collapses cleanly once the response begins.

## Props & Types

### `ReasoningProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `steps` | `readonly string[]` | No |
| `summary` | `string` | No |
| `duration` | `string` | No |
| `streaming` | `boolean` | No |
| `defaultOpen` | `boolean` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |
