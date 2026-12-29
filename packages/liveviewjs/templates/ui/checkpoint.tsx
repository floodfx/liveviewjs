import type { PhxEventAttr } from "liveviewjs";
import { Button } from "./button";
import { cn } from "./cn";

export interface CheckpointProps {
  id?: string;
  label: string;
  timestamp?: string;
  restoreLabel?: string;
  restoreEvent?: PhxEventAttr;
  class?: string;
}

/**
 * Conversation timeline divider marking a saved snapshot or rollback point.
 *
 * @example
 * ```tsx
 * <Checkpoint label="Before schema migration" timestamp="14:02" restoreEvent="restore-checkpoint" />
 * ```
 */
export function Checkpoint(props: CheckpointProps) {
  const {
    id,
    label,
    timestamp,
    restoreLabel = "Restore",
    restoreEvent,
    class: classAttr,
  } = props;

  return (
    <div
      id={id}
      data-slot="checkpoint"
      class={cn("flex min-w-0 items-center gap-2.5 py-1 text-xs text-muted-foreground", classAttr)}
    >
      <div class="h-px min-w-4 flex-1 bg-border" aria-hidden="true" />
      <div class="flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1">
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
          class="shrink-0"
          aria-hidden="true"
        >
          <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
        </svg>
        <span class="truncate font-medium text-foreground/85">{label}</span>
        {timestamp ? <span class="shrink-0 font-mono text-[10px] opacity-75">{timestamp}</span> : null}
        {restoreEvent ? (
          <Button
            size="xs"
            variant="ghost"
            data-slot="checkpoint-restore"
            phx-click={restoreEvent}
            class="ml-0.5 h-5 px-1.5 text-[11px]"
          >
            {restoreLabel}
          </Button>
        ) : null}
      </div>
      <div class="h-px min-w-4 flex-1 bg-border" aria-hidden="true" />
    </div>
  );
}
