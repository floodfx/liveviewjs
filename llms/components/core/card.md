# Card

Card container with Header, Title, Description, Action, Content, and Footer

## Installation

```bash
# Install card (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add card

# Inspect exports and snippet without writing files
npx liveviewjs info card

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-card)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `card` |
| **Category** | Core UI |
| **Copied File** | `card.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent`, `CardFooter` |

## Usage

```tsx
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "../components/ui";

<Card>
  <CardHeader>
    <CardTitle>Deployments</CardTitle>
    <CardDescription>Production status for your active app.</CardDescription>
  </CardHeader>
  <CardContent>All regions healthy.</CardContent>
  <CardFooter class="justify-end gap-2 border-t">
    <Button size="sm" variant="outline">Logs</Button>
    <Button size="sm">Deploy</Button>
  </CardFooter>
</Card>
```

## Notes

- **`Card`** — Surface container composed with `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent`, and `CardFooter`.

## Props & Types

### `CardProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `children` | `JSXChild` | No |
