import { JS } from "liveviewjs";
import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

/**
 * Container for grouping pending and completed background agent tasks.
 *
 * @example
 * ```tsx
 * <Queue>
 *   <QueueSection id="q-pending" title="Queued" count={2} defaultOpen>
 *     <QueueItem status="running" title="Indexing docs" />
 *     <QueueItem status="pending" title="Running smoke tests" />
 *   </QueueSection>
 * </Queue>
 * ```
 */
export function Queue(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="queue"
      class={cn(
        "flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3 text-card-foreground",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface QueueSectionProps {
  id: string;
  title: string;
  count?: number;
  defaultOpen?: boolean;
  class?: string;
  children?: JSXChild;
}

export function QueueSection(props: QueueSectionProps) {
  const { id, title, count, defaultOpen = false, class: classAttr, children } = props;
  const contentId = `${id}-content`;
  const chevronId = `${id}-chevron`;
  const toggleCmd = new JS()
    .toggle({ to: `#${contentId}` })
    .toggleClass("rotate-180", { to: `#${chevronId}` });

  return (
    <div id={id} data-slot="queue-section" class={cn("min-w-0", classAttr)}>
      <button
        type="button"
        data-slot="queue-trigger"
        aria-controls={contentId}
        phx-click={toggleCmd}
        class="flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
      >
        <span class="flex min-w-0 items-center gap-2">
          <span class="truncate">{title}</span>
          {typeof count === "number" ? (
            <span class="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {count}
            </span>
          ) : null}
        </span>
        <svg
          id={chevronId}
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
          class={cn(
            "size-3.5 shrink-0 transition-transform duration-150",
            defaultOpen ? "rotate-180" : ""
          )}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div
        id={contentId}
        data-slot="queue-content"
        style={defaultOpen ? undefined : "display: none"}
        class="flex min-w-0 flex-col gap-1 pt-1 pl-1.5"
      >
        {children}
      </div>
    </div>
  );
}

export type QueueItemStatus = "pending" | "running" | "completed";

export interface QueueItemProps {
  title: string;
  status?: QueueItemStatus;
  description?: string;
  class?: string;
}

export function QueueItem(props: QueueItemProps) {
  const { title, status = "pending", description, class: classAttr } = props;
  const dotClass =
    status === "completed"
      ? "bg-emerald-500"
      : status === "running"
        ? "bg-primary animate-pulse"
        : "border border-muted-foreground/60 bg-transparent";

  return (
    <div
      data-slot="queue-item"
      data-status={status}
      class={cn("flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-xs", classAttr)}
    >
      <span class={cn("size-2 shrink-0 rounded-full", dotClass)} aria-hidden="true" />
      <span
        class={cn(
          "min-w-0 flex-1 truncate",
          status === "completed" ? "text-muted-foreground line-through" : "text-foreground/90"
        )}
      >
        {title}
      </span>
      {description ? <span class="shrink-0 font-mono text-[10px] text-muted-foreground">{description}</span> : null}
    </div>
  );
}
