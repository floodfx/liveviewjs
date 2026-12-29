import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export type PlanStepStatus = "pending" | "in_progress" | "completed" | "failed";

/**
 * Structured multi-step plan card tracking what an agent intends to do and its progress.
 *
 * @example
 * ```tsx
 * <Plan>
 *   <PlanHeader>
 *     <PlanTitle>Migration plan</PlanTitle>
 *     <PlanDescription>2 / 3 complete</PlanDescription>
 *   </PlanHeader>
 *   <PlanStep status="completed" title="Back up database" />
 *   <PlanStep status="in_progress" title="Apply schema migration" />
 *   <PlanStep status="pending" title="Verify smoke checks" />
 * </Plan>
 * ```
 */
export function Plan(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="plan"
      class={cn(
        "flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3.5 text-card-foreground",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function PlanHeader(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="plan-header"
      class={cn("flex min-w-0 flex-wrap items-center justify-between gap-2 pb-1", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function PlanTitle(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <h3
      data-slot="plan-title"
      class={cn("m-0 text-sm font-semibold tracking-tight text-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </h3>
  );
}

export function PlanDescription(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <span
      data-slot="plan-description"
      class={cn("font-mono text-[11px] text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </span>
  );
}

export interface PlanStepProps {
  status: PlanStepStatus;
  title: string;
  description?: string;
  class?: string;
}

function PlanStepIcon({ status }: { status: PlanStepStatus }) {
  if (status === "completed") {
    return (
      <span class="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </span>
    );
  }
  if (status === "in_progress") {
    return (
      <span class="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center">
        <span class="size-2.5 animate-pulse rounded-full bg-primary ring-4 ring-primary/20" aria-hidden="true" />
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span class="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive">
        <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </span>
    );
  }
  return (
    <span class="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center">
      <span class="size-2.5 rounded-full border border-muted-foreground/50" aria-hidden="true" />
    </span>
  );
}

export function PlanStep(props: PlanStepProps) {
  const { status, title, description, class: classAttr } = props;
  return (
    <div
      data-slot="plan-step"
      data-status={status}
      class={cn("flex min-w-0 items-start gap-2.5 text-xs", classAttr)}
    >
      <PlanStepIcon status={status} />
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          class={cn(
            "font-medium leading-snug",
            status === "completed"
              ? "text-muted-foreground line-through"
              : status === "failed"
                ? "text-destructive"
                : status === "pending"
                  ? "text-muted-foreground"
                  : "text-foreground"
          )}
        >
          {title}
        </span>
        {description ? <span class="text-[11px] text-muted-foreground">{description}</span> : null}
      </div>
    </div>
  );
}
