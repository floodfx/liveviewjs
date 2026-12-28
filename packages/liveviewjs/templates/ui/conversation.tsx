import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

/**
 * Scrollable conversation shell for multi-turn agent chats.
 *
 * @example
 * ```tsx
 * <Conversation>
 *   <ConversationContent id="messages" phx-update="stream">
 *     {meta.streams.messages.map(([id, msg]) => <Message key={id} role={msg.role}>{msg.content}</Message>)}
 *   </ConversationContent>
 * </Conversation>
 * ```
 */
export function Conversation(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="conversation"
      class={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function ConversationContent(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="conversation-content"
      class={cn(
        "flex min-w-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto p-4",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface ConversationEmptyStateProps extends HTMLAttributes {
  icon?: JSXChild;
  title?: string;
  description?: string;
  children?: JSXChild;
}

export function ConversationEmptyState(props: ConversationEmptyStateProps) {
  const { icon, title = "Start a conversation", description, class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="conversation-empty-state"
      class={cn(
        "flex min-w-0 flex-1 flex-col items-center justify-center gap-2 px-4 py-10 text-center",
        classAttr,
        className
      )}
      {...rest}
    >
      {icon ? (
        <div class="inline-flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          {icon}
        </div>
      ) : null}
      <h3 class="m-0 text-sm font-semibold text-foreground">{title}</h3>
      {description ? <p class="m-0 max-w-sm text-xs text-muted-foreground">{description}</p> : null}
      {children}
    </div>
  );
}

export function ConversationScrollButton(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <button
      type="button"
      data-slot="conversation-scroll-button"
      aria-label="Scroll to latest message"
      class={cn(
        "inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm transition hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
        classAttr,
        className
      )}
      {...rest}
    >
      {children ?? (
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
          <path d="M12 5v14" />
          <path d="m19 12-7 7-7-7" />
        </svg>
      )}
    </button>
  );
}
