# Trace

Quiet collapsible timeline rows for agent steps and tool activity

## Installation

```bash
# Install trace (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add trace

# Inspect exports and snippet without writing files
npx liveviewjs info trace

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-trace)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `trace` |
| **Category** | AI & Agent |
| **Copied File** | `trace.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Trace`, `TraceLine`, `TraceIcon`, `TraceTitle`, `TraceDescription`, `TraceStatus`, `TraceCollapsibleTrigger`, `TraceCollapsibleContent`, `TraceCollapsible` |

## Usage

```tsx
import { Trace, TraceDescription, TraceLine, TraceStatus, TraceTitle } from "../components/ui";

<Trace>
  <TraceLine>
    <TraceStatus status="completed" />
    <TraceTitle>Loaded context</TraceTitle>
    <TraceDescription>3 files</TraceDescription>
  </TraceLine>
</Trace>
```

## Notes

- **`Trace`** — Quiet vertical timeline container for agent execution steps (reasoning, tool calls, shell commands, and confirmations).

## Props & Types

### `TraceStatusVariant`

```ts
export type TraceStatusVariant = "idle" | "running" | "completed" | "error" | "denied";
```

### `TraceStatusProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `status` | `TraceStatusVariant` | Yes |
| `label` | `string` | No |

### `TraceCollapsibleTriggerProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `targetId` | `string` | Yes |
| `chevronId` | `string` | No |
| `defaultOpen` | `boolean` | No |
| `children` | `JSXChild` | No |

### `TraceCollapsibleContentProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `defaultOpen` | `boolean` | No |
| `children` | `JSXChild` | No |

### `TraceCollapsibleProps`

| Prop | Type | Required |
| --- | --- | --- |
| `id` | `string` | Yes |
| `defaultOpen` | `boolean` | No |
| `trigger` | `JSXChild` | Yes |
| `class` | `string` | No |
| `children` | `JSXChild` | No |
