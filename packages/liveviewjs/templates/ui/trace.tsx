import { JS } from "liveviewjs";
import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export type TraceStatusVariant = "idle" | "running" | "completed" | "error" | "denied";

/**
 * Quiet vertical timeline container for agent execution steps (reasoning,
 * tool calls, shell commands, and confirmations).
 *
 * @example
 * ```tsx
 * <Trace>
 *   <TraceLine>
 *     <TraceIcon><svg ... /></TraceIcon>
 *     <TraceTitle>Loaded workspace context</TraceTitle>
 *     <TraceDescription>3 files</TraceDescription>
 *   </TraceLine>
 * </Trace>
 * ```
 */
export function Trace(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="trace"
      class={cn("flex min-w-0 flex-col gap-1 text-xs", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function TraceLine(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="trace-line"
      class={cn("flex min-w-0 items-center gap-2 text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function TraceIcon(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <span
      data-slot="trace-icon"
      class={cn(
        "inline-flex size-4 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </span>
  );
}

export function TraceTitle(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <span
      data-slot="trace-title"
      class={cn("min-w-0 truncate font-medium text-foreground/85", classAttr, className)}
      {...rest}
    >
      {children}
    </span>
  );
}

export function TraceDescription(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <span
      data-slot="trace-description"
      class={cn("min-w-0 truncate text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </span>
  );
}

export interface TraceStatusProps extends HTMLAttributes {
  status: TraceStatusVariant;
  label?: string;
}

const STATUS_DOT_CLASSES: Record<TraceStatusVariant, string> = {
  idle: "bg-muted-foreground/50",
  running: "bg-primary animate-pulse",
  completed: "bg-emerald-500",
  error: "bg-destructive",
  denied: "bg-muted-foreground/60",
};

export function TraceStatus(props: TraceStatusProps) {
  const { status, label, class: classAttr, className, ...rest } = props;
  return (
    <span
      data-slot="trace-status"
      data-status={status}
      class={cn("inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-muted-foreground", classAttr, className)}
      {...rest}
    >
      <span class={cn("size-1.5 rounded-full", STATUS_DOT_CLASSES[status])} aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

export interface TraceCollapsibleTriggerProps extends HTMLAttributes {
  targetId: string;
  chevronId?: string;
  defaultOpen?: boolean;
  children?: JSXChild;
}

export function TraceCollapsibleTrigger(props: TraceCollapsibleTriggerProps) {
  const {
    targetId,
    chevronId,
    defaultOpen = false,
    class: classAttr,
    className,
    children,
    ...rest
  } = props;

  const baseToggle = new JS().toggle({
    to: `#${targetId}`,
    in: ["transition-opacity ease-out duration-150", "opacity-0", "opacity-100"],
    out: ["transition-opacity ease-in duration-100", "opacity-100", "opacity-0"],
  });
  const toggleCmd = chevronId
    ? baseToggle.toggleClass("rotate-180", { to: `#${chevronId}` })
    : baseToggle;

  return (
    <button
      type="button"
      data-slot="trace-trigger"
      aria-controls={targetId}
      phx-click={toggleCmd}
      class={cn(
        "group flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-left text-xs text-muted-foreground transition-colors outline-none hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
        classAttr,
        className
      )}
      {...rest}
    >
      <span class="flex min-w-0 flex-1 items-center gap-2">{children}</span>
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
          "size-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-150 group-hover:text-foreground",
          defaultOpen ? "rotate-180" : ""
        )}
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
  );
}

export interface TraceCollapsibleContentProps extends HTMLAttributes {
  id: string;
  defaultOpen?: boolean;
  children?: JSXChild;
}

export function TraceCollapsibleContent(props: TraceCollapsibleContentProps) {
  const { id, defaultOpen = false, class: classAttr, className, children, ...rest } = props;
  return (
    <div
      id={id}
      data-slot="trace-content"
      style={defaultOpen ? undefined : "display: none"}
      class={cn("ml-2.5 min-w-0 border-l border-border pt-1.5 pb-1 pl-3.5", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface TraceCollapsibleProps {
  id: string;
  defaultOpen?: boolean;
  trigger: JSXChild;
  class?: string;
  children?: JSXChild;
}

export function TraceCollapsible(props: TraceCollapsibleProps) {
  const { id, defaultOpen = false, trigger, class: classAttr, children } = props;
  const contentId = `${id}-content`;
  const chevronId = `${id}-chevron`;

  return (
    <div id={id} data-slot="trace-collapsible" class={cn("min-w-0", classAttr)}>
      <TraceCollapsibleTrigger targetId={contentId} chevronId={chevronId} defaultOpen={defaultOpen}>
        {trigger}
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent id={contentId} defaultOpen={defaultOpen}>
        {children}
      </TraceCollapsibleContent>
    </div>
  );
}
