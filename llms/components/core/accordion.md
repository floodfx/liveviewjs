# Accordion

Zero-roundtrip collapsible Accordion powered by JS.toggle

## Installation

```bash
# Install accordion (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add accordion

# Inspect exports and snippet without writing files
npx liveviewjs info accordion

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-accordion)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `accordion` |
| **Category** | Core UI |
| **Copied File** | `accordion.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Accordion`, `AccordionItem` |

## Usage

```tsx
import { Accordion, AccordionItem } from "../components/ui";

<Accordion id="faq">
  <AccordionItem id="faq-1" title="Why copy components?" defaultOpen>
    You own the TSX and Tailwind classes directly in your app.
  </AccordionItem>
  <AccordionItem id="faq-2" title="Zero client state needed?">
    Yes — powered by LiveViewJS JS commands.
  </AccordionItem>
</Accordion>
```

## Notes

- **`AccordionItem`** — Collapsible Accordion with zero-roundtrip `JS.toggle` + chevron rotation.

## Props & Types

### `AccordionProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `children` | `JSXChild` | No |

### `AccordionItemProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `title` | `string` | Yes |
| `defaultOpen` | `boolean` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |
