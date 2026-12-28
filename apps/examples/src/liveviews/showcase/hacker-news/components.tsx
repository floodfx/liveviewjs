import { AsyncResult, JS, type LiveViewFC } from "liveviewjs";
import { formatRelativeTime } from "./api";
import {
  HN_FEED_TABS,
  type HackerNewsContext,
  type HnCommentNode,
  type HnCommentThread,
  type HnStory,
} from "./types";

function renderCommentNodes(nodes: HnCommentNode[]) {
  return nodes.map((comment) => (
    <article
      key={comment.id}
      class={
        comment.depth === 1
          ? "rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs"
          : "mt-2.5 border-l-2 border-brand/35 pl-3.5"
      }>
      <header class="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span class="font-semibold text-slate-800">{comment.by}</span>
        <span>·</span>
        <time>{formatRelativeTime(comment.time)}</time>
        {comment.replyCount > 0 ? (
          <span class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
            {comment.replyCount} {comment.replyCount === 1 ? "reply" : "replies"}
          </span>
        ) : null}
      </header>
      <div class="space-y-1.5 text-sm leading-relaxed text-slate-700">
        {comment.paragraphs.map((paragraph, idx) => (
          <p key={`${comment.id}-p-${idx}`} class="m-0 break-words whitespace-pre-wrap">
            {paragraph}
          </p>
        ))}
      </div>
      {comment.replies.length > 0 ? (
        <div class="mt-2.5 space-y-2">{renderCommentNodes(comment.replies)}</div>
      ) : null}
    </article>
  ));
}

export const HackerNewsHeader: LiveViewFC<{
  ctx: HackerNewsContext;
}> = ({ ctx }) => {
  const statusBadge =
    ctx.connectionMode === "error"
      ? {
          label: "Error",
          dot: "bg-rose-500",
          pill: "border-rose-200 bg-rose-50 text-rose-700",
        }
      : ctx.paused
      ? {
          label: ctx.pendingUpdates > 0 ? `Paused · ${ctx.pendingUpdates}` : "Paused",
          dot: "bg-amber-500",
          pill: "border-amber-200 bg-amber-50 text-amber-800",
        }
      : ctx.connectionMode === "sse" || ctx.connectionMode === "polling"
      ? {
          label: "Live",
          dot: "bg-emerald-500 animate-pulse",
          pill: "border-emerald-200 bg-emerald-50 text-emerald-700",
        }
      : {
          label: "Connecting",
          dot: "bg-slate-400 animate-pulse",
          pill: "border-slate-200 bg-slate-100 text-slate-600",
        };

  const refreshClick = JS.push("refresh-now").transition(
    ["transition-transform duration-300", "scale-95 opacity-80", "scale-100 opacity-100"],
    { time: 300 }
  );

  return (
    <header class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs">
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-2">
          <h1 class="m-0 font-display text-lg font-bold tracking-tight text-slate-900">
            HN <span class="text-brand">Live</span>
          </h1>
          <span
            id="hn-connection-badge"
            class={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${statusBadge.pill}`}>
            <span class={`h-1.5 w-1.5 rounded-full ${statusBadge.dot}`} />
            {statusBadge.label}
          </span>
        </div>

        <nav
          id="hn-feed-tabs"
          aria-label="Hacker News feeds"
          class="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-100/80 p-0.5">
          {HN_FEED_TABS.map((tab) => {
            const active = ctx.feed === tab.id;
            return (
              <button
                key={tab.id}
                id={`hn-tab-${tab.id}`}
                type="button"
                phx-click="select-feed"
                phx-value-feed={tab.id}
                aria-pressed={active}
                class={
                  active
                    ? "rounded-md border-0 bg-white px-2.5 py-1 text-xs font-semibold text-brand-dark shadow-xs ring-1 ring-brand/25"
                    : "rounded-md border-0 bg-transparent px-2.5 py-1 text-xs font-medium text-slate-600 shadow-none hover:bg-white/60 hover:text-slate-900"
                }>
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div class="flex flex-1 flex-wrap items-center justify-end gap-2">
        <form
          id="hn-search-form"
          phx-change="search"
          phx-submit="search"
          class="flex min-w-[180px] flex-1 items-center gap-1.5 sm:max-w-[240px]">
          <input
            id="hn-search-input"
            type="text"
            name="q"
            value={ctx.searchQuery}
            phx-debounce="180"
            placeholder="Search..."
            aria-label="Filter Hacker News stories"
            class="py-1.5 text-xs"
          />
          {ctx.searchQuery.length > 0 ? (
            <button
              id="hn-clear-search"
              type="button"
              phx-click="clear-search"
              aria-label="Clear search"
              class="shrink-0 px-2 py-1.5 text-xs">
              ✕
            </button>
          ) : null}
        </form>

        <div class="flex items-center gap-1.5">
          <button
            id="hn-toggle-pause"
            type="button"
            phx-click="toggle-pause"
            class={
              ctx.paused
                ? "border-brand bg-brand px-3 py-1.5 text-xs text-white hover:border-brand-dark hover:bg-brand-dark"
                : "px-3 py-1.5 text-xs"
            }>
            {ctx.paused ? "Resume" : "Pause"}
          </button>
          <button
            id="hn-refresh-btn"
            type="button"
            phx-click={refreshClick}
            disabled={ctx.loading}
            class="px-3 py-1.5 text-xs">
            {ctx.refreshing ? "Syncing" : "Refresh"}
          </button>
        </div>
      </div>
    </header>
  );
};

export const HackerNewsErrorBanner: LiveViewFC<{ apiError: string }> = ({ apiError }) => (
  <div
    id="hn-error-banner"
    role="alert"
    class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
    <div class="space-y-0.5">
      <p class="m-0 font-semibold">Live API unavailable</p>
      <p class="m-0 font-mono text-xs text-rose-700">{apiError}</p>
    </div>
    <button
      id="hn-retry-btn"
      type="button"
      phx-click="retry"
      class="border-rose-300 bg-white px-3 py-1.5 text-xs text-rose-800 hover:border-rose-400 hover:bg-rose-100">
      Retry
    </button>
  </div>
);

export const HackerNewsStoryList: LiveViewFC<{
  visibleStories: HnStory[];
  totalStories: number;
  loading: boolean;
  apiError: string | null;
  searchQuery: string;
  updateTick: number;
}> = ({ visibleStories, totalStories, loading, apiError, searchQuery, updateTick }) => (
  <section class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
    {loading && totalStories === 0 ? (
      <div id="hn-loading-state" class="divide-y divide-slate-100">
        {[1, 2, 3, 4, 5, 6].map((slot) => (
          <div key={slot} class="flex items-center gap-4 px-5 py-4">
            <div class="h-6 w-8 rounded bg-slate-100" />
            <div class="flex-1 space-y-2">
              <div class="h-4 w-3/4 rounded bg-slate-100" />
              <div class="h-3 w-1/3 rounded bg-slate-100" />
            </div>
          </div>
        ))}
      </div>
    ) : visibleStories.length === 0 ? (
      <div id="hn-empty-state" class="px-6 py-12 text-center text-sm text-slate-500">
        {apiError ? "No stories loaded." : `No stories match "${searchQuery}".`}
      </div>
    ) : (
      <ol id="hn-stories-list" class="m-0 list-none divide-y divide-slate-100 p-0">
        {visibleStories.map((story) => {
          const recentlyUpdated =
            story.updatedTick > 0 && story.updatedTick === updateTick && updateTick > 1;
          const openCommentsCmd = JS.push("open-comments", {
            value: { id: story.id },
          }).transition(
            [
              "transition-colors duration-300",
              "bg-teal-50/90 ring-1 ring-inset ring-brand/40",
              "bg-transparent",
            ],
            { to: `#hn-story-${story.id}`, time: 350 }
          );

          return (
            <li
              key={story.id}
              id={`hn-story-${story.id}`}
              class={
                recentlyUpdated
                  ? "group flex items-start gap-3.5 bg-teal-50/50 px-5 py-3.5 transition-colors duration-500 hover:bg-teal-50/80"
                  : "group flex items-start gap-3.5 px-5 py-3.5 transition-colors duration-500 hover:bg-slate-50/90"
              }>
              <div class="flex w-14 shrink-0 flex-col items-end pt-0.5 font-mono">
                <span class="text-sm font-bold text-slate-700">#{story.rank}</span>
                {story.isNew ? (
                  <span class="mt-0.5 rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-bold text-brand-dark">
                    NEW
                  </span>
                ) : story.rankDelta > 0 ? (
                  <span
                    title={`Climbed ${story.rankDelta} spots`}
                    class="mt-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    ▲ +{story.rankDelta}
                  </span>
                ) : story.rankDelta < 0 ? (
                  <span
                    title={`Dropped ${Math.abs(story.rankDelta)} spots`}
                    class="mt-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                    ▼ {story.rankDelta}
                  </span>
                ) : null}
              </div>

              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  {story.url ? (
                    <a
                      href={story.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="font-medium text-slate-900 no-underline transition hover:text-brand-dark hover:underline">
                      {story.title}
                    </a>
                  ) : (
                    <button
                      type="button"
                      phx-click={openCommentsCmd}
                      class="border-0 bg-transparent p-0 text-left font-medium text-slate-900 shadow-none hover:bg-transparent hover:text-brand-dark hover:underline">
                      {story.title}
                    </button>
                  )}
                  {story.domain ? (
                    <span class="font-mono text-xs text-slate-400">({story.domain})</span>
                  ) : null}
                </div>

                <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span class="inline-flex items-center gap-1 font-medium text-slate-700">
                    {story.score} pts
                    {story.scoreDelta > 0 ? (
                      <span class="rounded bg-emerald-50 px-1 py-0.2 font-mono text-[10px] font-semibold text-emerald-700">
                        +{story.scoreDelta}
                      </span>
                    ) : null}
                  </span>
                  <span>by {story.by}</span>
                  <span>{formatRelativeTime(story.time)}</span>
                  <a
                    href={`https://news.ycombinator.com/item?id=${story.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-slate-400 no-underline hover:text-brand-dark hover:underline">
                    HN ↗
                  </a>
                </div>
              </div>

              <div class="shrink-0">
                <button
                  type="button"
                  phx-click={openCommentsCmd}
                  aria-label={`Open comments for ${story.title}`}
                  class={
                    story.commentDelta > 0
                      ? "gap-1.5 border-brand/50 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-brand-dark transition-colors duration-300 hover:border-brand hover:bg-teal-100"
                      : "gap-1.5 border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand/50 hover:bg-teal-50/60 hover:text-brand-dark"
                  }>
                  <span>{story.descendants}</span>
                  <span class="hidden sm:inline">comments</span>
                  {story.commentDelta > 0 ? (
                    <span class="rounded-full bg-brand px-1.5 py-0.2 font-mono text-[10px] text-white">
                      +{story.commentDelta}
                    </span>
                  ) : null}
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    )}
  </section>
);

export const HackerNewsCommentDrawer: LiveViewFC<{
  activeStory: HnStory;
  comments: AsyncResult<HnCommentThread>;
}> = ({ activeStory, comments }) => (
  <div
    id="hn-comment-drawer-overlay"
    class="fixed inset-0 z-40 flex justify-end bg-slate-950/45 backdrop-blur-[1px]"
    phx-window-keydown="close-comments"
    phx-key="Escape">
    <div class="flex-1 cursor-pointer" phx-click="close-comments" aria-hidden="true" />
    <aside
      id="hn-comment-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="Live comment thread"
      class="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-slate-50 shadow-2xl">
      <header class="border-b border-slate-200 bg-white px-5 py-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1 space-y-1">
            <span class="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-dark">
              #{activeStory.rank} · {activeStory.descendants} comments
            </span>
            <h2 class="m-0 font-display text-lg font-bold leading-snug text-slate-900">
              {activeStory.title}
            </h2>
            <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{activeStory.score} points</span>
              <span>·</span>
              <span>by {activeStory.by}</span>
              <span>·</span>
              <span>{formatRelativeTime(activeStory.time)}</span>
              {activeStory.url ? (
                <a
                  href={activeStory.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="font-medium text-brand-dark no-underline hover:underline">
                  Open article ↗
                </a>
              ) : null}
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <button
              id="hn-drawer-refresh"
              type="button"
              phx-click="refresh-comments"
              class="px-2.5 py-1 text-xs">
              Reload
            </button>
            <button
              id="hn-drawer-close"
              type="button"
              phx-click="close-comments"
              aria-label="Close comment drawer"
              class="px-2.5 py-1 text-xs">
              ✕
            </button>
          </div>
        </div>
      </header>

      <div class="flex-1 space-y-4 overflow-y-auto p-5">
        {activeStory.textParagraphs.length > 0 ? (
          <div class="rounded-xl border border-brand/25 bg-teal-50/40 p-4 text-sm leading-relaxed text-slate-800">
            {activeStory.textParagraphs.map((paragraph, idx) => (
              <p key={`story-text-${idx}`} class="mb-2 last:mb-0 whitespace-pre-wrap">
                {paragraph}
              </p>
            ))}
          </div>
        ) : null}

        <AsyncResult
          of={comments}
          loading={
            <div
              id="hn-comments-loading"
              class="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
              <p class="m-0 font-medium text-slate-700">Loading comments...</p>
              <div class="h-3 w-5/6 rounded bg-slate-100" />
              <div class="h-3 w-2/3 rounded bg-slate-100" />
            </div>
          }
          failed={(err) => (
            <div
              id="hn-comments-error"
              class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
              <p class="m-0 font-semibold">Live API unavailable</p>
              <p class="mt-1 mb-3 font-mono text-xs text-rose-700">{err}</p>
              <button
                type="button"
                phx-click="refresh-comments"
                class="border-rose-300 bg-white text-xs text-rose-800">
                Retry
              </button>
            </div>
          )}>
          {(thread, { reloading }) => (
            <div class="space-y-3" aria-busy={reloading}>
              {reloading ? (
                <div class="text-right font-mono text-xs text-brand-dark">Refreshing...</div>
              ) : null}
              {thread.comments.length === 0 ? (
                <p class="rounded-xl border border-slate-200 bg-white p-5 text-center text-sm text-slate-500">
                  No comments yet.
                </p>
              ) : (
                <div id="hn-comments-tree" class="space-y-3">
                  {renderCommentNodes(thread.comments)}
                </div>
              )}
            </div>
          )}
        </AsyncResult>
      </div>
    </aside>
  </div>
);
