import type { HTMLAttributes, JSXChild, PhxEventAttr } from "liveviewjs";
import { cn } from "./cn";

/**
 * Wrapping row of quick-reply or follow-up prompt suggestion pills.
 *
 * @example
 * ```tsx
 * <Suggestions>
 *   <Suggestion prompt="Summarize errors" phx-click="quick-prompt">Summarize errors</Suggestion>
 *   <Suggestion prompt="Audit slow queries" phx-click="quick-prompt">Audit slow queries</Suggestion>
 * </Suggestions>
 * ```
 */
export function Suggestions(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="suggestions"
      class={cn("flex min-w-0 flex-wrap items-center gap-1.5", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface SuggestionProps extends HTMLAttributes {
  prompt?: string;
  "phx-click"?: PhxEventAttr;
  children?: JSXChild;
}

export function Suggestion(props: SuggestionProps) {
  const { prompt, class: classAttr, className, children, ...rest } = props;
  return (
    <button
      type="button"
      data-slot="suggestion"
      phx-value-prompt={prompt}
      class={cn(
        "inline-flex max-w-full cursor-pointer items-center rounded-full border border-border bg-background px-3 py-1 text-left text-xs font-medium text-muted-foreground transition-colors hover:border-ring hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
        classAttr,
        className
      )}
      {...rest}
    >
      <span class="truncate">{children ?? prompt}</span>
    </button>
  );
}
