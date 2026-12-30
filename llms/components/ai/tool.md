# Tool

Collapsible tool-call trace row with status icon, input, and output

## Installation

```bash
# Install tool (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add tool

# Inspect exports and snippet without writing files
npx liveviewjs info tool

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-tool)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `tool` |
| **Category** | AI & Agent |
| **Copied File** | `tool.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn`, `trace`, `code-block` |
| **Exports** | `Tool`, `ToolInput`, `ToolOutput` |

## Usage

```tsx
import { CodeBlock, Tool, ToolInput, ToolOutput } from "../components/ui";

<Tool id="tool-1" name="sqlite_query" status="completed" summary="4 rows · 1.8 ms">
  <ToolInput>
    <CodeBlock language="sql" size="sm" variant="dark" wrap>{"SELECT * FROM orders LIMIT 4;"}</CodeBlock>
  </ToolInput>
  <ToolOutput><p class="text-xs text-muted-foreground">4 rows returned.</p></ToolOutput>
</Tool>
```

## Notes

- **`Tool`** — Collapsible tool-call trace row built on `TraceCollapsible`. Collapsed by default once finished so completed tool inputs/outputs stay out of the way until inspected.

## Props & Types

### `ToolStatus`

```ts
export type ToolStatus = "pending" | "running" | "completed" | "error" | "denied";
```

### `ToolProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `name` | `string` | Yes |
| `status` | `ToolStatus` | Yes |
| `title` | `string` | No |
| `summary` | `string` | No |
| `defaultOpen` | `boolean` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |
