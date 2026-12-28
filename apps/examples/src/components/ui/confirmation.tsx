import type { HTMLAttributes, JSXChild, PhxEventAttr } from "liveviewjs";
import { Button } from "./button";
import { cn } from "./cn";
import { TraceIcon, TraceLine, TraceTitle } from "./trace";

export type ConfirmationState = "approval-requested" | "approved" | "denied";

export function ConfirmationTitle(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="confirmation-title"
      class={cn("text-sm font-medium text-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function ConfirmationDescription(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <p
      data-slot="confirmation-description"
      class={cn("m-0 text-xs leading-relaxed text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </p>
  );
}

export function ConfirmationActions(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="confirmation-actions"
      class={cn("flex flex-wrap items-center justify-end gap-2 pt-1", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface ConfirmationProps {
  id?: string;
  title: string;
  description?: string;
  state?: ConfirmationState;
  approveLabel?: string;
  denyLabel?: string;
  approveEvent?: PhxEventAttr;
  denyEvent?: PhxEventAttr;
  approveId?: string;
  denyId?: string;
  class?: string;
  children?: JSXChild;
}

/**
 * Inline human-in-the-loop approval prompt for agent tool execution.
 * Renders an alert card with **Deny** / **Approve** actions while awaiting
 * confirmation, then collapses into a quiet `TraceLine` once answered.
 *
 * @example
 * ```tsx
 * <Confirmation
 *   id="confirm-sql"
 *   title="Run sqlite_query?"
 *   description="Read-only query against quarterly_metrics."
 *   state="approval-requested"
 *   approveEvent="approve-tool"
 *   denyEvent="deny-tool"
 * >
 *   <CodeBlock language="sql" size="sm" variant="dark" wrap>{"SELECT * FROM orders LIMIT 5;"}</CodeBlock>
 * </Confirmation>
 * ```
 */
export function Confirmation(props: ConfirmationProps) {
  const {
    id,
    title,
    description,
    state = "approval-requested",
    approveLabel = "Approve",
    denyLabel = "Deny",
    approveEvent,
    denyEvent,
    approveId,
    denyId,
    class: classAttr,
    children,
  } = props;

  if (state === "approved" || state === "denied") {
    const approved = state === "approved";
    return (
      <TraceLine id={id} data-slot="confirmation" data-state={state} class={cn("px-1 py-1", classAttr)}>
        <TraceIcon>
          {approved ? (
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
          ) : (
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
              <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
            </svg>
          )}
        </TraceIcon>
        <TraceTitle class={cn(approved ? "text-foreground/80" : "text-muted-foreground font-normal")}>
          {approved ? `Approved: ${title}` : `Denied: ${title}`}
        </TraceTitle>
      </TraceLine>
    );
  }

  return (
    <div
      id={id}
      data-slot="confirmation"
      data-state={state}
      role="region"
      aria-label={title}
      class={cn(
        "flex min-w-0 flex-col gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-3.5 dark:border-amber-400/30 dark:bg-amber-500/10",
        classAttr
      )}
    >
      <div class="flex min-w-0 items-start gap-2.5">
        <span class="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300">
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
            <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
            <path d="M12 8v4" />
            <path d="M12 16h.01" />
          </svg>
        </span>
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <ConfirmationTitle>{title}</ConfirmationTitle>
          {description ? <ConfirmationDescription>{description}</ConfirmationDescription> : null}
        </div>
      </div>

      {children ? <div class="min-w-0">{children}</div> : null}

      <ConfirmationActions>
        <Button id={denyId} variant="outline" size="sm" phx-click={denyEvent}>
          {denyLabel}
        </Button>
        <Button id={approveId} variant="default" size="sm" phx-click={approveEvent}>
          {approveLabel}
        </Button>
      </ConfirmationActions>
    </div>
  );
}
