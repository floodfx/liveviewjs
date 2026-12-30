# Artifact

Framed output card for generated code, SQL, documents, or previews

## Installation

```bash
# Install artifact (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add artifact

# Inspect exports and snippet without writing files
npx liveviewjs info artifact

# Or install all 16 AI & Agent components
npx liveviewjs add --ai
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [AI Agent Components catalog](https://www.liveviewjs.com/examples/ai-components/#specimen-artifact)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `artifact` |
| **Category** | AI & Agent |
| **Copied File** | `artifact.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Artifact`, `ArtifactHeader`, `ArtifactTitle`, `ArtifactDescription`, `ArtifactActions`, `ArtifactContent` |

## Usage

```tsx
import { Artifact, ArtifactActions, ArtifactContent, ArtifactDescription, ArtifactHeader, ArtifactTitle, Button, CodeBlock } from "../components/ui";

<Artifact>
  <ArtifactHeader>
    <div>
      <ArtifactTitle>revenue_q4.sql</ArtifactTitle>
      <ArtifactDescription>Read-only aggregation query</ArtifactDescription>
    </div>
    <ArtifactActions><Button size="xs" variant="outline">Run</Button></ArtifactActions>
  </ArtifactHeader>
  <ArtifactContent>
    <CodeBlock language="sql" size="sm" variant="dark" wrap>{"SELECT * FROM orders;"}</CodeBlock>
  </ArtifactContent>
</Artifact>
```

## Notes

- **`Artifact`** — Framed output card for generated documents, code, SQL, or live previews with a header bar and action buttons slot.
