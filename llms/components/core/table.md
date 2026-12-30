# Table

Responsive Table primitives compatible with keyed diffs

## Installation

```bash
# Install table (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add table

# Inspect exports and snippet without writing files
npx liveviewjs info table

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-table)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `table` |
| **Category** | Core UI |
| **Copied File** | `table.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Table`, `TableHeader`, `TableBody`, `TableFooter`, `TableRow`, `TableHead`, `TableCell`, `TableCaption` |

## Usage

```tsx
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui";

<Table>
  <TableHeader>
    <TableRow>
      <TableHead>Member</TableHead>
      <TableHead>Status</TableHead>
    </TableRow>
  </TableHeader>
  <TableBody>
    {ctx.members.map((m) => (
      <TableRow key={m.id}>
        <TableCell>{m.name}</TableCell>
        <TableCell><Badge>{m.status}</Badge></TableCell>
      </TableRow>
    ))}
  </TableBody>
</Table>
```

## Notes

- **`Table`** — Horizontally scrollable Table wrapper compatible with keyed LiveView diffs.

## Props & Types

### `TableElementProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `children` | `JSXChild` | No |
