import type { JSXChild } from "liveviewjs";
import { cn } from "./cn";
import { TraceCollapsible, TraceIcon, TraceTitle } from "./trace";

export interface ReasoningProps {
  id: string;
  steps?: readonly string[];
  summary?: string;
  duration?: string;
  streaming?: boolean;
  defaultOpen?: boolean;
  class?: string;
  children?: JSXChild;
}

/**
 * Collapsible chain-of-thought row built on `TraceCollapsible`. Shows a calm
 * pulsing `"Thinking..."` label while streaming, then collapses cleanly once
 * the response begins.
 *
 * @example
 * ```tsx
 * <Reasoning id="think-1" steps={msg.thinkingSteps} streaming={msg.status === "streaming"} />
 * ```
 */
export function Reasoning(props: ReasoningProps) {
  const {
    id,
    steps,
    summary,
    duration,
    streaming = false,
    defaultOpen = false,
    class: classAttr,
    children,
  } = props;

  const label = streaming
    ? "Thinking..."
    : (summary ??
      (duration
        ? `Thought for ${duration}`
        : steps && steps.length > 0
          ? `Thought (${steps.length} ${steps.length === 1 ? "step" : "steps"})`
          : "Thought"));

  return (
    <TraceCollapsible
      id={id}
      defaultOpen={defaultOpen}
      class={classAttr}
      trigger={
        <>
          <TraceIcon>
            {streaming ? (
              <span class="size-2 animate-pulse rounded-full bg-primary" aria-hidden="true" />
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
                <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
              </svg>
            )}
          </TraceIcon>
          <TraceTitle class={cn(streaming ? "text-foreground" : "text-muted-foreground font-normal")}>
            {label}
          </TraceTitle>
        </>
      }
    >
      {children ? (
        children
      ) : steps && steps.length > 0 ? (
        <ol class="m-0 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground">
          {steps.map((step) => (
            <li>{step}</li>
          ))}
        </ol>
      ) : null}
    </TraceCollapsible>
  );
}
