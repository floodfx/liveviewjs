# Avatar

Avatar with AvatarImage, AvatarFallback, and size variants

## Installation

```bash
# Install avatar (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add avatar

# Inspect exports and snippet without writing files
npx liveviewjs info avatar

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-avatar)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `avatar` |
| **Category** | Core UI |
| **Copied File** | `avatar.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `AvatarImage`, `AvatarFallback`, `Avatar` |

## Usage

```tsx
import { Avatar } from "../components/ui";

<Avatar src="/avatars/ada.jpg" alt="Ada Lovelace" size="default" />
<Avatar alt="Barbara Liskov" size="default" />
<Avatar alt="Donnie Flood" fallback="DF" size="lg" />
```

## Notes

- **`Avatar`** — Circular avatar supporting image `src`, automatic initials fallback, or custom children.

## Props & Types

### `AvatarSize`

```ts
export type AvatarSize = "default" | "sm" | "lg";
```

### `AvatarProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `src` | `string` | No |
| `alt` | `string` | No |
| `fallback` | `string` | No |
| `size` | `AvatarSize` | No |
| `children` | `JSXChild` | No |
