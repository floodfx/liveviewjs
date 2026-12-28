import type { JSXChild } from "liveviewjs";
import { cn } from "./cn";
import { TraceCollapsible, TraceIcon, TraceTitle } from "./trace";

export interface SourceItemProps {
  title: string;
  href: string;
  domain?: string;
  class?: string;
}

export function SourceItem(props: SourceItemProps) {
  const { title, href, domain, class: classAttr } = props;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-slot="source-item"
      class={cn(
        "flex min-w-0 items-center justify-between gap-2 rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-xs text-foreground no-underline transition-colors hover:border-ring hover:bg-accent/60",
        classAttr
      )}
    >
      <span class="flex min-w-0 items-center gap-2">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="shrink-0 text-muted-foreground"
          aria-hidden="true"
        >
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
        <span class="min-w-0 truncate font-medium">{title}</span>
      </span>
      {domain ? (
        <span class="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
          {domain}
        </span>
      ) : null}
    </a>
  );
}

export interface SourcesProps {
  id: string;
  count?: number;
  label?: string;
  defaultOpen?: boolean;
  class?: string;
  children?: JSXChild;
}

/**
 * Collapsible grounding/citation list built on `TraceCollapsible`.
 *
 * @example
 * ```tsx
 * <Sources id="sources-1" count={2}>
 *   <SourceItem title="LiveViewJS Routing" href="/docs/routing" domain="liveviewjs.com" />
 *   <SourceItem title="JS Commands" href="/docs/js-commands" domain="liveviewjs.com" />
 * </Sources>
 * ```
 */
export function Sources(props: SourcesProps) {
  const { id, count, label, defaultOpen = false, class: classAttr, children } = props;
  const triggerLabel =
    label ?? (typeof count === "number" ? `Used ${count} ${count === 1 ? "source" : "sources"}` : "Sources");

  return (
    <TraceCollapsible
      id={id}
      defaultOpen={defaultOpen}
      class={classAttr}
      trigger={
        <>
          <TraceIcon>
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
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
            </svg>
          </TraceIcon>
          <TraceTitle class="font-normal text-muted-foreground">{triggerLabel}</TraceTitle>
        </>
      }
    >
      <div data-slot="sources-list" class="flex min-w-0 flex-col gap-1.5">
        {children}
      </div>
    </TraceCollapsible>
  );
}
