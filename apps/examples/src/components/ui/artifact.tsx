import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

/**
 * Framed output card for generated documents, code, SQL, or live previews
 * with a header bar and action buttons slot.
 *
 * @example
 * ```tsx
 * <Artifact>
 *   <ArtifactHeader>
 *     <div>
 *       <ArtifactTitle>revenue_q4.sql</ArtifactTitle>
 *       <ArtifactDescription>Read-only aggregation query</ArtifactDescription>
 *     </div>
 *     <ArtifactActions>
 *       <Button size="xs" variant="outline" phx-click="run-artifact">Run</Button>
 *     </ArtifactActions>
 *   </ArtifactHeader>
 *   <ArtifactContent>
 *     <CodeBlock language="sql" size="sm" variant="dark" wrap>{"SELECT * FROM orders LIMIT 5;"}</CodeBlock>
 *   </ArtifactContent>
 * </Artifact>
 * ```
 */
export function Artifact(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="artifact"
      class={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function ArtifactHeader(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="artifact-header"
      class={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3.5 py-2.5",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function ArtifactTitle(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="artifact-title"
      class={cn("truncate font-mono text-xs font-semibold text-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function ArtifactDescription(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <p
      data-slot="artifact-description"
      class={cn("m-0 truncate text-[11px] text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </p>
  );
}

export function ArtifactActions(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="artifact-actions"
      class={cn("flex shrink-0 items-center gap-1.5", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function ArtifactContent(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="artifact-content"
      class={cn("min-w-0 p-3.5", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}
