import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export type MessageRole = "user" | "assistant" | "system";

export interface MessageProps extends HTMLAttributes {
  role: MessageRole;
  children?: JSXChild;
}

/**
 * Turn wrapper for `user`, `assistant`, or `system` messages. User turns
 * align right inside a compact pill; assistant turns sit cleanly on the canvas.
 *
 * @example
 * ```tsx
 * <Message role="user">
 *   <MessageContent>Summarize Q4 revenue anomalies</MessageContent>
 * </Message>
 * <Message role="assistant">
 *   <MessageContent>APAC dropped 6.8% QoQ.</MessageContent>
 *   <MessageActions>
 *     <MessageAction phx-click="retry">Retry</MessageAction>
 *   </MessageActions>
 * </Message>
 * ```
 */
export function Message(props: MessageProps) {
  const { role, class: classAttr, className, children, ...rest } = props;
  const roleClasses =
    role === "user"
      ? "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-foreground px-3.5 py-2 text-sm text-background"
      : role === "system"
        ? "mx-auto max-w-md rounded-lg bg-muted/60 px-3 py-1.5 text-center text-xs text-muted-foreground"
        : "mr-auto flex w-full min-w-0 flex-col gap-2 text-sm text-foreground";

  return (
    <article
      data-slot="message"
      data-role={role}
      class={cn("min-w-0", roleClasses, classAttr, className)}
      {...rest}
    >
      {children}
    </article>
  );
}

export function MessageContent(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="message-content"
      class={cn("min-w-0 whitespace-pre-wrap break-words leading-relaxed", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function MessageActions(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="message-actions"
      class={cn("flex flex-wrap items-center gap-1 pt-0.5 text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function MessageAction(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <button
      type="button"
      data-slot="message-action"
      class={cn(
        "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 [&_svg]:size-3.5",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
