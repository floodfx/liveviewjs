import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";
import { TraceCollapsible, TraceDescription, TraceIcon, TraceTitle } from "./trace";

export type ToolStatus = "pending" | "running" | "completed" | "error" | "denied";

function getDefaultToolTitle(name: string, status: ToolStatus): string {
  switch (status) {
    case "running":
      return `Running ${name}...`;
    case "completed":
      return `Ran ${name}`;
    case "error":
      return `${name} failed`;
    case "denied":
      return `Denied ${name}`;
    case "pending":
    default:
      return `Pending ${name}`;
  }
}

function ToolStatusIcon({ status }: { status: ToolStatus }) {
  if (status === "running") {
    return (
      <span
        class="inline-block size-3 animate-spin rounded-full border-2 border-primary border-t-transparent"
        aria-hidden="true"
      />
    );
  }
  if (status === "completed") {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.25"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="text-emerald-600 dark:text-emerald-400"
        aria-hidden="true"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }
  if (status === "error") {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="text-destructive"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
    );
  }
  if (status === "denied") {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="text-muted-foreground"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
      </svg>
    );
  }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

export interface ToolProps {
  id: string;
  name: string;
  status: ToolStatus;
  title?: string;
  summary?: string;
  defaultOpen?: boolean;
  class?: string;
  children?: JSXChild;
}

/**
 * Collapsible tool-call trace row built on `TraceCollapsible`. Collapsed by
 * default once finished so completed tool inputs/outputs stay out of the way
 * until inspected.
 *
 * @example
 * ```tsx
 * <Tool id="tool-1" name="sqlite_query" status="completed" summary="4 rows · 1.8 ms">
 *   <ToolInput>
 *     <CodeBlock language="sql" size="sm" variant="dark" wrap>{"SELECT * FROM orders;"}</CodeBlock>
 *   </ToolInput>
 *   <ToolOutput>...</ToolOutput>
 * </Tool>
 * ```
 */
export function Tool(props: ToolProps) {
  const {
    id,
    name,
    status,
    title,
    summary,
    defaultOpen = false,
    class: classAttr,
    children,
  } = props;

  return (
    <TraceCollapsible
      id={id}
      defaultOpen={defaultOpen}
      class={classAttr}
      trigger={
        <>
          <TraceIcon>
            <ToolStatusIcon status={status} />
          </TraceIcon>
          <TraceTitle class={cn(status === "error" ? "text-destructive" : undefined)}>
            {title ?? getDefaultToolTitle(name, status)}
          </TraceTitle>
          {summary ? <TraceDescription class="font-mono text-[11px]">{summary}</TraceDescription> : null}
        </>
      }
    >
      <div data-slot="tool-body" class="flex min-w-0 flex-col gap-2.5">
        {children}
      </div>
    </TraceCollapsible>
  );
}

export function ToolInput(props: HTMLAttributes & { label?: string; children?: JSXChild }) {
  const { label = "Input", class: classAttr, className, children, ...rest } = props;
  return (
    <div data-slot="tool-input" class={cn("flex min-w-0 flex-col gap-1", classAttr, className)} {...rest}>
      <span class="font-mono text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
        {label}
      </span>
      {children}
    </div>
  );
}

export function ToolOutput(props: HTMLAttributes & { label?: string; children?: JSXChild }) {
  const { label = "Output", class: classAttr, className, children, ...rest } = props;
  return (
    <div data-slot="tool-output" class={cn("flex min-w-0 flex-col gap-1", classAttr, className)} {...rest}>
      <span class="font-mono text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
        {label}
      </span>
      {children}
    </div>
  );
}
