# Sources

Collapsible citation and grounding source links (alias: citations)

## Installation

```bash
# Install sources (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add sources

# Inspect exports and snippet without writing files
npx liveviewjs info sources

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-sources)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `sources` |
| **Category** | AI & Agent |
| **Copied File** | `sources.tsx` |
| **Aliases** | `citations` |
| **Dependencies** | `cn`, `trace` |
| **Exports** | `SourceItem`, `Sources` |

## Usage

```tsx
import { SourceItem, Sources } from "../components/ui";

<Sources id="sources-1" count={2}>
  <SourceItem title="LiveViewJS Routing" href="/docs/routing" domain="liveviewjs.com" />
  <SourceItem title="JS Commands" href="/docs/js-commands" domain="liveviewjs.com" />
</Sources>
```

## Notes

- **`Sources`** — Collapsible grounding/citation list built on `TraceCollapsible`.

## Props & Types

### `SourceItemProps`

| Prop | Type | Required |
| --- | --- | --- |
| `title` | `string` | Yes |
| `href` | `string` | Yes |
| `domain` | `string` | No |
| `class` | `string` | No |

### `SourcesProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `count` | `number` | No |
| `label` | `string` | No |
| `defaultOpen` | `boolean` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |
