# Queue

Collapsible pending and completed background task queue

## Installation

```bash
# Install queue (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add queue

# Inspect exports and snippet without writing files
npx liveviewjs info queue

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-queue)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `queue` |
| **Category** | AI & Agent |
| **Copied File** | `queue.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Queue`, `QueueSection`, `QueueItem` |

## Usage

```tsx
import { Queue, QueueItem, QueueSection } from "../components/ui";

<Queue>
  <QueueSection id="q-active" title="Active" count={2} defaultOpen>
    <QueueItem status="running" title="Indexing docs" />
    <QueueItem status="pending" title="Running checks" />
  </QueueSection>
</Queue>
```

## Notes

- **`Queue`** — Container for grouping pending and completed background agent tasks.

## Props & Types

### `QueueItemStatus`

```ts
export type QueueItemStatus = "pending" | "running" | "completed";
```

### `QueueSectionProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `title` | `string` | Yes |
| `count` | `number` | No |
| `defaultOpen` | `boolean` | No |
| `class` | `string` | No |
| `children` | `JSXChild` | No |

### `QueueItemProps`

| Prop | Type | Required |
| --- | --- | --- |
| `title` | `string` | Yes |
| `status` | `QueueItemStatus` | No |
| `description` | `string` | No |
| `class` | `string` | No |
