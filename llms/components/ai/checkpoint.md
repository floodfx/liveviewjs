# Checkpoint

Timeline divider marking a saved state snapshot with optional restore

## Installation

```bash
# Install checkpoint (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add checkpoint

# Inspect exports and snippet without writing files
npx liveviewjs info checkpoint

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-checkpoint)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `checkpoint` |
| **Category** | AI & Agent |
| **Copied File** | `checkpoint.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn`, `button` |
| **Exports** | `Checkpoint` |

## Usage

```tsx
import { Checkpoint } from "../components/ui";

<Checkpoint label="Before schema migration" timestamp="14:02" restoreEvent="restore" />
```

## Notes

- **`Checkpoint`** — Conversation timeline divider marking a saved snapshot or rollback point.

## Props & Types

### `CheckpointProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | No |
| `label` | `string` | Yes |
| `timestamp` | `string` | No |
| `restoreLabel` | `string` | No |
| `restoreEvent` | `PhxEventAttr` | No |
| `class` | `string` | No |
