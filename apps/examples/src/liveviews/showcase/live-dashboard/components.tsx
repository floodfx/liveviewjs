import type { LiveStream, LiveViewFC } from "liveviewjs";
import { formatClock, formatNumber, STREAM_TAIL_LIMIT } from "./stream";
import type { LiveDashboardContext, WikiEditItem } from "./types";

function eventTypeBadgeClass(type: string): string {
  if (type === "new") return "bg-emerald-100 text-emerald-800";
  if (type === "categorize") return "bg-indigo-100 text-indigo-800";
  if (type === "log") return "bg-slate-200 text-slate-700";
  return "bg-teal-50 text-brand-dark";
}

export const DashboardHeader: LiveViewFC<{ ctx: LiveDashboardContext }> = ({ ctx }) => {
  const statusBadge =
    ctx.connectionStatus === "error"
      ? {
          label: "Disconnected",
          dot: "bg-rose-500",
          pill: "border-rose-200 bg-rose-50 text-rose-700",
        }
      : ctx.paused
      ? {
          label:
            ctx.pausedDroppedCount > 0
              ? `Paused · ${formatNumber(ctx.pausedDroppedCount)} skipped`
              : "Paused",
          dot: "bg-amber-500",
          pill: "border-amber-200 bg-amber-50 text-amber-800",
        }
      : ctx.connectionStatus === "live"
      ? {
          label: ctx.transport === "fetch-sse" ? "Live Firehose (Fetch SSE)" : "Live Firehose SSE",
          dot: "bg-emerald-500 animate-pulse",
          pill: "border-brand/30 bg-teal-50 text-brand-dark",
        }
      : {
          label: "Connecting...",
          dot: "bg-slate-400 animate-pulse",
          pill: "border-slate-200 bg-slate-100 text-slate-600",
        };

  return (
    <section class="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2.5">
            <h1 class="m-0 font-display text-2xl font-bold tracking-tight text-slate-900">
              Wikipedia Real-Time <span class="text-brand">Firehose</span>
            </h1>
            <span
              id="wiki-connection-badge"
              class={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${statusBadge.pill}`}>
              <span class={`h-2 w-2 rounded-full ${statusBadge.dot}`} />
              {statusBadge.label}
            </span>
          </div>
          <p class="m-0 text-sm text-slate-600">
            Live{" "}
            <code class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-brand-dark">
              stream.wikimedia.org
            </code>{" "}
            EventStream with zero-JS server-rendered SVG charts and an{" "}
            <code class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-brand-dark">
              O(1)
            </code>{" "}
            memory{" "}
            <code class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-brand-dark">
              socket.stream
            </code>{" "}
            live tail.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            id="wiki-toggle-pause"
            type="button"
            phx-click="toggle-pause"
            class={
              ctx.paused
                ? "border-brand bg-brand text-white hover:border-brand-dark hover:bg-brand-dark"
                : ""
            }>
            {ctx.paused ? "Resume Stream" : "Pause Stream"}
          </button>
          <button
            id="wiki-toggle-bots"
            type="button"
            phx-click="toggle-bots"
            aria-pressed={ctx.hideBots}
            class={
              ctx.hideBots ? "border-brand/50 bg-teal-50 text-brand-dark hover:bg-teal-100" : ""
            }>
            {ctx.hideBots ? "Bots Hidden" : "Hide Bots"}
          </button>
        </div>
      </div>
    </section>
  );
};

export const DashboardErrorBanner: LiveViewFC<{ apiError: string }> = ({ apiError }) => (
  <div
    id="wiki-error-banner"
    role="alert"
    class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-900">
    <div class="space-y-0.5">
      <p class="m-0 font-semibold">Live API unavailable — check connection</p>
      <p class="m-0 font-mono text-xs text-rose-700">{apiError}</p>
    </div>
    <button
      id="wiki-retry-btn"
      type="button"
      phx-click="retry"
      class="border-rose-300 bg-white text-rose-800 hover:border-rose-400 hover:bg-rose-100">
      Retry
    </button>
  </div>
);

export const DashboardKpiGrid: LiveViewFC<{ ctx: LiveDashboardContext }> = ({ ctx }) => {
  const humanPct = ctx.totalEvents > 0 ? Math.round((ctx.humanEvents / ctx.totalEvents) * 100) : 0;
  const botPct = ctx.totalEvents > 0 ? 100 - humanPct : 0;
  const topWikiLeader = ctx.topWikis[0]?.label ?? "—";

  return (
    <section
      id="wiki-kpi-grid"
      aria-label="Real-time throughput metrics"
      class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <p class="m-0 text-xs font-semibold tracking-wide text-slate-500 uppercase">Edits / sec</p>
        <p
          id="kpi-edits-per-sec"
          class="mt-2 mb-1 font-mono text-3xl font-extrabold tracking-tight text-slate-900">
          {ctx.editsPerSec.toFixed(1)}
        </p>
        <p class="m-0 font-mono text-xs text-slate-500">
          Peak: <span class="font-semibold text-brand-dark">{ctx.peakEditsPerSec}/s</span>
        </p>
      </article>

      <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <p class="m-0 text-xs font-semibold tracking-wide text-slate-500 uppercase">Total Events</p>
        <p
          id="kpi-total-events"
          class="mt-2 mb-1 font-mono text-3xl font-extrabold tracking-tight text-slate-900">
          {formatNumber(ctx.totalEvents)}
        </p>
        <p class="m-0 font-mono text-xs text-slate-500">
          Last event: {ctx.lastEventAt ? formatClock(ctx.lastEventAt) : "waiting"}
        </p>
      </article>

      <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <p class="m-0 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          Human vs. Bot
        </p>
        <p
          id="kpi-human-bot"
          class="mt-2 mb-2 font-mono text-2xl font-extrabold tracking-tight text-slate-900">
          <span class="text-brand-dark">{humanPct}%</span>
          <span class="mx-1.5 text-base font-normal text-slate-300">/</span>
          <span class="text-slate-600">{botPct}%</span>
        </p>
        <div class="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div class="bg-brand transition-all duration-300" style={`width: ${humanPct}%;`} />
          <div class="bg-slate-400 transition-all duration-300" style={`width: ${botPct}%;`} />
        </div>
      </article>

      <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <p class="m-0 text-xs font-semibold tracking-wide text-slate-500 uppercase">Active Wikis</p>
        <p
          id="kpi-active-wikis"
          class="mt-2 mb-1 font-mono text-3xl font-extrabold tracking-tight text-slate-900">
          {formatNumber(ctx.activeWikiCount)}
        </p>
        <p class="m-0 truncate font-mono text-xs text-slate-500">
          Top: <span class="font-semibold text-brand-dark">{topWikiLeader}</span>
        </p>
      </article>
    </section>
  );
};

export const DashboardEditTail: LiveViewFC<{
  ctx: LiveDashboardContext;
  editsStream: LiveStream<WikiEditItem>;
}> = ({ ctx, editsStream }) => (
  <section class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4">
      <div>
        <h2 class="m-0 font-display text-base font-semibold text-slate-900">
          Live Edit Tail{" "}
          <span class="ml-1 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-600">
            limit: {STREAM_TAIL_LIMIT}
          </span>
        </h2>
        <p class="m-0 text-xs text-slate-500">
          Streamed via{" "}
          <code class="font-mono text-[11px] text-brand-dark">
            socket.stream(&quot;edits&quot;, ..., {"{ at: 0, limit: 40 }"})
          </code>{" "}
          for constant server memory.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <form
          id="wiki-filter-form"
          phx-change="update-filter"
          phx-submit="update-filter"
          class="flex items-center gap-2">
          <input
            id="wiki-filter-input"
            type="text"
            name="filter"
            value={ctx.filterInput}
            phx-debounce="200"
            placeholder="Text or /regex/ (e.g. enwiki|commons)"
            aria-label="Filter Wikimedia edits by text or regex"
            class="w-64"
          />
          {ctx.filterInput.length > 0 ? (
            <button
              id="wiki-clear-filter"
              type="button"
              phx-click="clear-filter"
              class="px-2.5 py-2 text-xs">
              Clear
            </button>
          ) : null}
        </form>
        <button id="wiki-clear-tail" type="button" phx-click="clear-tail" class="px-3 py-2 text-xs">
          Reset Tail
        </button>
      </div>
    </div>

    {ctx.filterError ? (
      <div
        id="wiki-filter-error"
        class="border-b border-amber-200 bg-amber-50 px-5 py-2 font-mono text-xs text-amber-800">
        Invalid regex: {ctx.filterError}
      </div>
    ) : null}

    {ctx.tailCount === 0 ? (
      <div id="wiki-tail-empty" class="px-6 py-10 text-center text-sm text-slate-500">
        {ctx.apiError
          ? "Stream disconnected. Click Retry above to reconnect."
          : ctx.paused
          ? "Stream is paused. Resume to receive live Wikimedia edits."
          : "Listening for matching Wikimedia recent changes..."}
      </div>
    ) : null}

    <ul
      id="wiki-edits-stream"
      phx-update="stream"
      class="m-0 list-none divide-y divide-slate-100 p-0">
      {editsStream.map(([domId, edit]: [string, WikiEditItem]) => (
        <li
          id={domId}
          class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-5 py-3 text-sm transition hover:bg-slate-50/90">
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${eventTypeBadgeClass(
                  edit.type
                )}`}>
                {edit.type}
              </span>
              <span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {edit.wikiLabel}
              </span>
              {edit.titleUrl ? (
                <a
                  href={edit.titleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="truncate font-medium text-slate-900 no-underline hover:text-brand-dark hover:underline">
                  {edit.title}
                </a>
              ) : (
                <span class="truncate font-medium text-slate-900">{edit.title}</span>
              )}
              {edit.minor ? (
                <span
                  title="Minor edit"
                  class="rounded border border-slate-200 px-1 py-0.2 font-mono text-[10px] text-slate-500">
                  m
                </span>
              ) : null}
            </div>
            {edit.comment ? (
              <p class="m-0 truncate text-xs text-slate-500">{edit.comment}</p>
            ) : null}
          </div>

          <div class="flex shrink-0 items-center gap-3 font-mono text-xs">
            <span
              class={
                edit.byteDelta > 0
                  ? "font-semibold text-emerald-700"
                  : edit.byteDelta < 0
                  ? "font-semibold text-rose-600"
                  : "text-slate-400"
              }>
              {edit.byteDelta > 0 ? `+${edit.byteDelta}` : `${edit.byteDelta}`} B
            </span>
            <span class="inline-flex items-center gap-1 text-slate-600">
              <span class="max-w-[140px] truncate">{edit.user}</span>
              {edit.bot ? (
                <span class="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  BOT
                </span>
              ) : null}
            </span>
            <time class="text-slate-400">{formatClock(edit.timestamp)}</time>
          </div>
        </li>
      ))}
    </ul>
  </section>
);
