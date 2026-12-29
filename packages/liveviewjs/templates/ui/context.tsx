import { JS } from "liveviewjs";
import { cn } from "./cn";

export interface ContextProps {
  id?: string;
  usedTokens: number;
  maxTokens: number;
  inputTokens?: number;
  outputTokens?: number;
  cachedTokens?: number;
  label?: string;
  class?: string;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

/**
 * Compact context-window token usage meter with optional collapsible breakdown.
 *
 * @example
 * ```tsx
 * <Context id="ctx-1" usedTokens={82000} maxTokens={128000} inputTokens={68000} outputTokens={14000} />
 * ```
 */
export function Context(props: ContextProps) {
  const {
    id,
    usedTokens,
    maxTokens,
    inputTokens,
    outputTokens,
    cachedTokens,
    label = "Context",
    class: classAttr,
  } = props;

  const safeMax = Math.max(1, maxTokens);
  const pct = Math.min(100, Math.round((usedTokens / safeMax) * 100));
  const barColor =
    pct >= 95 ? "bg-destructive" : pct >= 80 ? "bg-amber-500" : "bg-primary";
  const hasBreakdown =
    typeof inputTokens === "number" ||
    typeof outputTokens === "number" ||
    typeof cachedTokens === "number";
  const detailsId = id ? `${id}-details` : undefined;

  const summary = (
    <div class="flex w-full min-w-0 flex-col gap-1.5">
      <div class="flex min-w-0 items-center justify-between gap-2 text-xs">
        <span class="font-medium text-foreground/85">{label}</span>
        <span class="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
          {formatCompact(usedTokens)} / {formatCompact(safeMax)} ({pct}%)
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        class="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div class={cn("h-full rounded-full transition-all", barColor)} style={`width: ${pct}%`} />
      </div>
    </div>
  );

  return (
    <div
      id={id}
      data-slot="context"
      class={cn("flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3", classAttr)}
    >
      {hasBreakdown && detailsId ? (
        <>
          <button
            type="button"
            data-slot="context-trigger"
            aria-controls={detailsId}
            phx-click={new JS().toggle({ to: `#${detailsId}` })}
            class="w-full cursor-pointer border-0 bg-transparent p-0 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {summary}
          </button>
          <div
            id={detailsId}
            style="display: none"
            class="grid grid-cols-2 gap-1.5 border-t border-border pt-2 font-mono text-[11px] text-muted-foreground sm:grid-cols-3"
          >
            {typeof inputTokens === "number" ? <span>In: {formatCompact(inputTokens)}</span> : null}
            {typeof outputTokens === "number" ? <span>Out: {formatCompact(outputTokens)}</span> : null}
            {typeof cachedTokens === "number" ? <span>Cache: {formatCompact(cachedTokens)}</span> : null}
          </div>
        </>
      ) : (
        summary
      )}
    </div>
  );
}
