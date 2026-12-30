# Code Block

Mobile-safe scrollable code and tool output container (alias: code)

## Installation

```bash
# Install code-block (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add code-block

# Inspect exports and snippet without writing files
npx liveviewjs info code-block

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-code-block)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `code-block` |
| **Category** | AI & Agent |
| **Copied File** | `code-block.tsx` |
| **Aliases** | `code` |
| **Dependencies** | `cn` |
| **Exports** | `CodeBlockHeader`, `CodeBlockContent`, `CodeBlock` |

## Usage

```tsx
import { CodeBlock } from "../components/ui";

<CodeBlock language="sql" size="sm" variant="dark" wrap>
  {"SELECT region, COUNT(*) FROM orders GROUP BY region;"}
</CodeBlock>
```

## Notes

- **`CodeBlock`** — Compact, mobile-safe code and tool output container for commands, SQL, JSON arguments, and terminal output inside `Trace` or `Tool` rows.

## Props & Types

### `CodeBlockHeaderProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `children` | `JSXChild` | No |

### `CodeBlockContentProps`

Extends `Omit<HTMLAttributes, "wrap">`.

| Prop | Type | Required |
| --- | --- | --- |
| `size` | `"sm" \| "default"` | No |
| `variant` | `"default" \| "dark"` | No |
| `wrap` | `boolean` | No |
| `maxHeightClass` | `string` | No |
| `children` | `JSXChild` | No |

### `CodeBlockProps`

| Prop | Type | Required |
| --- | --- | --- |
| `title` | `string` | No |
| `language` | `string` | No |
| `size` | `"sm" \| "default"` | No |
| `variant` | `"default" \| "dark"` | No |
| `wrap` | `boolean` | No |
| `maxHeightClass` | `string` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |
