import type { HTMLAttributes, JSXChild, PhxEventAttr } from "liveviewjs";
import { Button, type ButtonProps } from "./button";
import { cn } from "./cn";

export interface PromptInputProps extends HTMLAttributes {
  "phx-submit"?: PhxEventAttr;
  "phx-change"?: PhxEventAttr;
  children?: JSXChild;
}

/**
 * Multi-line prompt composer shell with toolbar and send/stop submit button.
 *
 * @example
 * ```tsx
 * <PromptInput phx-change="draft-change" phx-submit="send-prompt">
 *   <PromptInputTextarea name="prompt" value={ctx.draft} placeholder="Ask anything..." />
 *   <PromptInputToolbar>
 *     <span class="text-xs text-muted-foreground">Model: default</span>
 *     <PromptInputSubmit status={ctx.streaming ? "streaming" : "ready"} stopEvent="stop-stream" />
 *   </PromptInputToolbar>
 * </PromptInput>
 * ```
 */
export function PromptInput(props: PromptInputProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <form
      data-slot="prompt-input"
      class={cn(
        "flex min-w-0 flex-col rounded-2xl border border-input bg-background p-2.5 shadow-xs transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20 dark:bg-input/20",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </form>
  );
}

export interface PromptInputTextareaProps extends HTMLAttributes {
  name?: string;
  value?: string;
  placeholder?: string;
  rows?: number;
}

export function PromptInputTextarea(props: PromptInputTextareaProps) {
  const {
    name = "prompt",
    value = "",
    placeholder = "Ask anything...",
    rows = 2,
    class: classAttr,
    className,
    ...rest
  } = props;
  return (
    <textarea
      name={name}
      rows={rows}
      placeholder={placeholder}
      data-slot="prompt-input-textarea"
      class={cn(
        "min-h-[2.75rem] w-full min-w-0 resize-none border-0 bg-transparent px-1 py-0.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0",
        classAttr,
        className
      )}
      {...rest}
    >
      {value}
    </textarea>
  );
}

export function PromptInputToolbar(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="prompt-input-toolbar"
      class={cn("flex min-w-0 flex-wrap items-center justify-between gap-2 pt-2", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export type PromptSubmitStatus = "ready" | "streaming" | "disabled";

export interface PromptInputSubmitProps extends ButtonProps {
  status?: PromptSubmitStatus;
  stopEvent?: PhxEventAttr;
  label?: string;
  stopLabel?: string;
}

export function PromptInputSubmit(props: PromptInputSubmitProps) {
  const {
    status = "ready",
    stopEvent,
    label = "Send",
    stopLabel = "Stop",
    class: classAttr,
    className,
    ...rest
  } = props;

  if (status === "streaming") {
    return (
      <Button
        type="button"
        variant="destructive"
        size="sm"
        data-slot="prompt-input-submit"
        phx-click={stopEvent}
        class={cn("rounded-xl", classAttr, className)}
        {...rest}
      >
        <span class="size-2 rounded-[2px] bg-current" aria-hidden="true" />
        <span>{stopLabel}</span>
      </Button>
    );
  }

  return (
    <Button
      type="submit"
      size="sm"
      disabled={status === "disabled"}
      data-slot="prompt-input-submit"
      class={cn("rounded-xl", classAttr, className)}
      {...rest}
    >
      <span>{label}</span>
    </Button>
  );
}
