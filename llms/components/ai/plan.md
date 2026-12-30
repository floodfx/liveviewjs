# Plan

Multi-step agent plan card with pending/active/completed/failed steps

## Installation

```bash
# Install plan (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add plan

# Inspect exports and snippet without writing files
npx liveviewjs info plan

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-plan)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `plan` |
| **Category** | AI & Agent |
| **Copied File** | `plan.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Plan`, `PlanHeader`, `PlanTitle`, `PlanDescription`, `PlanStep` |

## Usage

```tsx
import { Plan, PlanDescription, PlanHeader, PlanStep, PlanTitle } from "../components/ui";

<Plan>
  <PlanHeader>
    <PlanTitle>Deploy checklist</PlanTitle>
    <PlanDescription>1 / 3 complete</PlanDescription>
  </PlanHeader>
  <PlanStep status="completed" title="Run typecheck" />
  <PlanStep status="in_progress" title="Apply migration" />
  <PlanStep status="pending" title="Verify health" />
</Plan>
```

## Notes

- **`Plan`** — Structured multi-step plan card tracking what an agent intends to do and its progress.

## Props & Types

### `PlanStepStatus`

```ts
export type PlanStepStatus = "pending" | "in_progress" | "completed" | "failed";
```

### `PlanStepProps`

| Prop | Type | Required |
| --- | --- | --- |
| `status` | `PlanStepStatus` | Yes |
| `title` | `string` | Yes |
| `description` | `string` | No |
| `class` | `string` | No |
