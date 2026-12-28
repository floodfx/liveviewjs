import { AsyncResult, createLiveView, JS, type LiveViewSocket } from "liveviewjs";
import { normalizeBasePath, withBasePath } from "../../galleryBasePath";

const HN_API_BASE = "https://hacker-news.firebaseio.com/v0";
const HN_UPDATES_URL = `${HN_API_BASE}/updates.json`;
const STORY_LIMIT = 30;
const SSE_DEBOUNCE_MS = 2500;
const PERIODIC_SYNC_MS = 18000;
const FALLBACK_POLL_MS = 12000;
const MAX_COMMENT_DEPTH = 3;
const TOP_LEVEL_COMMENTS_LIMIT = 12;
const CHILD_COMMENTS_LIMIT = 4;
const GRANDCHILD_COMMENTS_LIMIT = 2;

export type HnFeedKind = "top" | "new" | "best" | "ask" | "show";

export interface HnFeedTab {
  readonly id: HnFeedKind;
  readonly label: string;
  readonly endpoint: string;
}

export const HN_FEED_TABS: readonly HnFeedTab[] = [
  { id: "top", label: "Top", endpoint: "topstories" },
  { id: "new", label: "New", endpoint: "newstories" },
  { id: "best", label: "Best", endpoint: "beststories" },
  { id: "ask", label: "Ask", endpoint: "askstories" },
  { id: "show", label: "Show", endpoint: "showstories" },
];

export interface HnStory {
  id: number;
  rank: number;
  prevRank: number | null;
  rankDelta: number;
  isNew: boolean;
  title: string;
  url: string | null;
  domain: string | null;
  by: string;
  score: number;
  scoreDelta: number;
  descendants: number;
  commentDelta: number;
  time: number;
  kids: number[];
  textParagraphs: string[];
  updatedTick: number;
}

export interface HnCommentNode {
  id: number;
  by: string;
  time: number;
  paragraphs: string[];
  depth: number;
  replyCount: number;
  replies: HnCommentNode[];
}

export interface HnCommentThread {
  storyId: number;
  storyTitle: string;
  totalFetched: number;
  comments: HnCommentNode[];
}

export type HnConnectionMode = "connecting" | "sse" | "polling" | "error";

export interface HackerNewsContext {
  feed: HnFeedKind;
  searchQuery: string;
  stories: HnStory[];
  loading: boolean;
  refreshing: boolean;
  paused: boolean;
  pendingUpdates: number;
  connectionMode: HnConnectionMode;
  apiError: string | null;
  lastUpdatedAt: number | null;
  updateTick: number;
  rankMovesTotal: number;
  activeStoryId: number | null;
  comments: AsyncResult<HnCommentThread>;
}

export type HackerNewsEvents =
  | { type: "select-feed"; feed: string }
  | { type: "search"; q?: string }
  | { type: "clear-search" }
  | { type: "toggle-pause" }
  | { type: "refresh-now" }
  | { type: "retry" }
  | { type: "open-comments"; id: string | number }
  | { type: "refresh-comments" }
  | { type: "close-comments" };

export type HackerNewsInfos =
  | { type: "sse_connected" }
  | { type: "sse_update"; changedIds: number[] }
  | { type: "periodic_sync" }
  | { type: "sse_error"; message: string };

interface HnRawItem {
  id?: number;
  type?: string;
  deleted?: boolean;
  dead?: boolean;
  by?: string;
  time?: number;
  text?: string;
  title?: string;
  url?: string;
  score?: number;
  descendants?: number;
  kids?: number[];
}

interface HnLiveConnection {
  eventSource: EventSource | null;
  pollTimer: ReturnType<typeof setInterval> | null;
  syncTimer: ReturnType<typeof setInterval> | null;
  debounceTimer: ReturnType<typeof setTimeout> | null;
  pendingIds: Set<number>;
  closed: boolean;
  paused: boolean;
}

const activeConnections = new Map<string, HnLiveConnection>();

function isValidFeed(value: string | null | undefined): value is HnFeedKind {
  return (
    value === "top" || value === "new" || value === "best" || value === "ask" || value === "show"
  );
}

function feedEndpoint(feed: HnFeedKind): string {
  const tab = HN_FEED_TABS.find((t) => t.id === feed) ?? HN_FEED_TABS[0];
  return `${HN_API_BASE}/${tab.endpoint}.json`;
}

function sanitizeExternalUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function extractDomain(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#([0-9]+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/**
 * Safely converts untrusted HN HTML comment/post text into plain-text paragraphs.
 * All tags are stripped and entities decoded once; TSX auto-escapes rendered text nodes.
 * Never pass untrusted HN HTML to `safe()`.
 */
function stripHnHtmlToParagraphs(rawHtml: string | undefined): string[] {
  if (!rawHtml || typeof rawHtml !== "string") return [];
  const withBreaks = rawHtml
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*\/?\s*p\b[^>]*>/gi, "\n\n")
    .replace(/<\s*pre\b[^>]*>/gi, "\n\n")
    .replace(/<\s*\/pre\s*>/gi, "\n\n");
  const stripped = withBreaks.replace(/<[^>]*>/g, "");
  const decoded = decodeHtmlEntities(stripped);
  return decoded
    .split(/\n{2,}/)
    .map((p) => p.replace(/[ \t]+/g, " ").trim())
    .filter((p) => p.length > 0);
}

function formatRelativeTime(unixSeconds: number): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) return "just now";
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds);
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function formatClockTime(timestampMs: number | null): string {
  if (!timestampMs) return "—";
  const date = new Date(timestampMs);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from Hacker News API`);
  }
  return (await response.json()) as T;
}

async function fetchStoryItems(
  ids: number[],
  signal: AbortSignal,
  concurrency: number = 10
): Promise<Map<number, HnRawItem>> {
  const results = new Map<number, HnRawItem>();
  let cursor = 0;

  async function worker() {
    while (cursor < ids.length && !signal.aborted) {
      const idx = cursor++;
      const id = ids[idx];
      try {
        const item = await fetchJson<HnRawItem | null>(`${HN_API_BASE}/item/${id}.json`, signal);
        if (item && typeof item.id === "number" && !item.deleted && !item.dead) {
          results.set(item.id, item);
        }
      } catch (err) {
        if (signal.aborted) throw err;
        // Skip individual flaky item while preserving the rest of the feed.
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, ids.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

async function fetchFeedSnapshot(
  feed: HnFeedKind,
  previousStories: HnStory[],
  changedIds: number[] | null,
  nextTick: number,
  signal: AbortSignal
): Promise<{ stories: HnStory[]; rankMoves: number }> {
  const allIds = await fetchJson<number[]>(feedEndpoint(feed), signal);
  if (!Array.isArray(allIds)) {
    throw new Error("Unexpected response from Hacker News feed endpoint");
  }

  const topIds = allIds.slice(0, STORY_LIMIT);
  const prevById = new Map<number, HnStory>();
  for (const s of previousStories) {
    prevById.set(s.id, s);
  }

  const changedSet = changedIds ? new Set(changedIds) : null;
  const idsToFetch = topIds.filter((id) => {
    if (!prevById.has(id)) return true;
    if (!changedSet) return true;
    return changedSet.has(id);
  });

  const fetchedMap =
    idsToFetch.length > 0
      ? await fetchStoryItems(idsToFetch, signal)
      : new Map<number, HnRawItem>();

  const hasPriorList = previousStories.length > 0;
  let rankMoves = 0;
  const stories: HnStory[] = [];

  for (let i = 0; i < topIds.length; i++) {
    const id = topIds[i];
    const rank = i + 1;
    const prev = prevById.get(id);
    const raw = fetchedMap.get(id);

    if (!raw && !prev) continue;

    const title = raw?.title ?? prev?.title ?? `Story #${id}`;
    const url = raw ? sanitizeExternalUrl(raw.url) : prev?.url ?? null;
    const domain = raw ? extractDomain(url) : prev?.domain ?? null;
    const by = raw?.by ?? prev?.by ?? "anonymous";
    const score = typeof raw?.score === "number" ? raw.score : prev?.score ?? 0;
    const descendants =
      typeof raw?.descendants === "number" ? raw.descendants : prev?.descendants ?? 0;
    const time = typeof raw?.time === "number" ? raw.time : prev?.time ?? 0;
    const kids = Array.isArray(raw?.kids) ? raw.kids : prev?.kids ?? [];
    const textParagraphs = raw ? stripHnHtmlToParagraphs(raw.text) : prev?.textParagraphs ?? [];

    const prevRank = prev ? prev.rank : null;
    const rankDelta = prevRank !== null ? prevRank - rank : 0;
    const isNew = hasPriorList && prev === undefined;
    const scoreDelta = prev ? Math.max(0, score - prev.score) : 0;
    const commentDelta = prev ? Math.max(0, descendants - prev.descendants) : 0;

    if (rankDelta !== 0) {
      rankMoves += 1;
    }

    const bumped = isNew || rankDelta !== 0 || scoreDelta > 0 || commentDelta > 0;
    stories.push({
      id,
      rank,
      prevRank,
      rankDelta,
      isNew,
      title,
      url,
      domain,
      by,
      score,
      scoreDelta,
      descendants,
      commentDelta,
      time,
      kids,
      textParagraphs,
      updatedTick: bumped ? nextTick : prev?.updatedTick ?? 0,
    });
  }

  return { stories, rankMoves };
}

async function fetchCommentTree(story: HnStory, signal: AbortSignal): Promise<HnCommentThread> {
  // Fetch the latest story item first so newly posted comments appear immediately.
  const latestStory = await fetchJson<HnRawItem | null>(
    `${HN_API_BASE}/item/${story.id}.json`,
    signal
  );
  const rootKids = Array.isArray(latestStory?.kids) ? latestStory.kids : story.kids;
  let totalFetched = 0;

  async function loadLevel(ids: number[], depth: number): Promise<HnCommentNode[]> {
    if (depth > MAX_COMMENT_DEPTH || ids.length === 0 || signal.aborted) {
      return [];
    }
    const limit =
      depth === 1
        ? TOP_LEVEL_COMMENTS_LIMIT
        : depth === 2
        ? CHILD_COMMENTS_LIMIT
        : GRANDCHILD_COMMENTS_LIMIT;
    const slice = ids.slice(0, limit);
    const rawItems = await fetchStoryItems(slice, signal, 8);
    const nodes: HnCommentNode[] = [];

    for (const id of slice) {
      const raw = rawItems.get(id);
      if (!raw || raw.deleted || raw.dead) continue;
      const paragraphs = stripHnHtmlToParagraphs(raw.text);
      if (paragraphs.length === 0) continue;
      totalFetched += 1;
      const childIds = Array.isArray(raw.kids) ? raw.kids : [];
      const replies = depth < MAX_COMMENT_DEPTH ? await loadLevel(childIds, depth + 1) : [];
      nodes.push({
        id,
        by: raw.by ?? "anonymous",
        time: raw.time ?? 0,
        paragraphs,
        depth,
        replyCount: childIds.length,
        replies,
      });
    }

    return nodes;
  }

  const comments = await loadLevel(rootKids, 1);
  return {
    storyId: story.id,
    storyTitle: latestStory?.title ?? story.title,
    totalFetched,
    comments,
  };
}

function safeSendInfo(
  conn: HnLiveConnection,
  socket: LiveViewSocket<HackerNewsContext, HackerNewsInfos>,
  info: HackerNewsInfos
): void {
  if (conn.closed) return;
  try {
    socket.sendInfo(info);
  } catch {
    // Ignore info sends racing with socket teardown.
  }
}

function cleanupConnection(id: string): void {
  const conn = activeConnections.get(id);
  if (!conn) return;
  conn.closed = true;
  if (conn.eventSource) {
    try {
      conn.eventSource.close();
    } catch {
      // Ignore close errors.
    }
    conn.eventSource = null;
  }
  if (conn.pollTimer) {
    clearInterval(conn.pollTimer);
    conn.pollTimer = null;
  }
  if (conn.syncTimer) {
    clearInterval(conn.syncTimer);
    conn.syncTimer = null;
  }
  if (conn.debounceTimer) {
    clearTimeout(conn.debounceTimer);
    conn.debounceTimer = null;
  }
  conn.pendingIds.clear();
  activeConnections.delete(id);
}

function parseFirebaseUpdateIds(rawData: string): number[] {
  try {
    const payload = JSON.parse(rawData) as {
      path?: string;
      data?: { items?: unknown } | unknown;
    } | null;
    if (!payload || typeof payload !== "object") return [];
    const data = payload.data;
    if (data && typeof data === "object" && "items" in data) {
      const items = (data as { items?: unknown }).items;
      if (Array.isArray(items)) {
        return items.filter((n): n is number => typeof n === "number");
      }
    }
    if (payload.path === "/items" && Array.isArray(data)) {
      return data.filter((n): n is number => typeof n === "number");
    }
    return [];
  } catch {
    return [];
  }
}

function startLiveUpdates(
  socket: LiveViewSocket<HackerNewsContext, HackerNewsInfos>
): HnConnectionMode {
  cleanupConnection(socket.id);

  const conn: HnLiveConnection = {
    eventSource: null,
    pollTimer: null,
    syncTimer: null,
    debounceTimer: null,
    pendingIds: new Set<number>(),
    closed: false,
    paused: socket.context.paused,
  };
  activeConnections.set(socket.id, conn);

  const queueUpdateIds = (ids: number[]) => {
    if (conn.closed) return;
    for (const id of ids) {
      conn.pendingIds.add(id);
    }
    if (!conn.debounceTimer) {
      conn.debounceTimer = setTimeout(() => {
        conn.debounceTimer = null;
        if (conn.closed) return;
        const batch = Array.from(conn.pendingIds);
        conn.pendingIds.clear();
        safeSendInfo(conn, socket, { type: "sse_update", changedIds: batch });
      }, SSE_DEBOUNCE_MS);
    }
  };

  if (typeof EventSource === "function") {
    try {
      const es = new EventSource(HN_UPDATES_URL);
      conn.eventSource = es;

      const onFirebaseEvent = (ev: Event) => {
        if (conn.closed) return;
        const data = (ev as MessageEvent).data;
        if (typeof data === "string") {
          const ids = parseFirebaseUpdateIds(data);
          queueUpdateIds(ids);
        }
      };

      es.addEventListener("open", () => {
        safeSendInfo(conn, socket, { type: "sse_connected" });
      });
      es.addEventListener("put", onFirebaseEvent);
      es.addEventListener("patch", onFirebaseEvent);
      es.addEventListener("message", onFirebaseEvent);
      es.addEventListener("error", () => {
        if (conn.closed) return;
        if (es.readyState === EventSource.CLOSED) {
          safeSendInfo(conn, socket, {
            type: "sse_error",
            message: "EventSource connection closed by Hacker News Firebase API",
          });
        }
      });

      // Periodic feed-order check so top-30 rank reorders surface promptly alongside SSE item updates.
      conn.syncTimer = setInterval(() => {
        if (!conn.closed && !conn.paused) {
          safeSendInfo(conn, socket, { type: "periodic_sync" });
        }
      }, PERIODIC_SYNC_MS);

      return "sse";
    } catch {
      // Fall through to polling fallback if EventSource construction fails.
    }
  }

  // Fallback polling when EventSource is unavailable (e.g. Node SSR runtime).
  conn.pollTimer = setInterval(() => {
    if (conn.closed || conn.paused) return;
    void fetch(HN_UPDATES_URL, { headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { items?: unknown }) => {
        const ids = Array.isArray(data?.items)
          ? data.items.filter((n): n is number => typeof n === "number")
          : [];
        safeSendInfo(conn, socket, { type: "sse_update", changedIds: ids });
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        safeSendInfo(conn, socket, { type: "sse_error", message: msg });
      });
  }, FALLBACK_POLL_MS);

  return "polling";
}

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

export function createHackerNewsLiveView(basePath: string = "") {
  const normalizedBase = normalizeBasePath(basePath);
  const routePath = withBasePath(normalizedBase, "/showcase/hacker-news");

  const startFeedFetch = (
    socket: LiveViewSocket<HackerNewsContext, HackerNewsInfos>,
    options: { reset?: boolean; changedIds?: number[] | null; feed?: HnFeedKind } = {}
  ) => {
    const feed = options.feed ?? socket.context.feed;
    const prevStories = options.reset ? [] : socket.context.stories;
    const nextTick = socket.context.updateTick + 1;

    socket.assign({
      loading: prevStories.length === 0,
      refreshing: prevStories.length > 0,
    });

    socket.startAsync(
      "fetch-feed",
      async (signal) =>
        fetchFeedSnapshot(feed, prevStories, options.changedIds ?? null, nextTick, signal),
      (outcome, liveSocket) => {
        if (outcome.ok) {
          const { stories, rankMoves } = outcome.result;
          liveSocket.assign((ctx) => ({
            stories,
            loading: false,
            refreshing: false,
            apiError: null,
            lastUpdatedAt: Date.now(),
            updateTick: nextTick,
            rankMovesTotal: options.reset ? 0 : ctx.rankMovesTotal + rankMoves,
          }));
        } else {
          const errMessage =
            typeof outcome.error === "string" && outcome.error.length > 0
              ? outcome.error
              : "Unable to reach Hacker News Firebase API";
          liveSocket.assign({
            loading: false,
            refreshing: false,
            connectionMode: "error",
            apiError: errMessage,
          });
        }
      }
    );
  };

  return createLiveView<HackerNewsContext, HackerNewsEvents, HackerNewsInfos>({
    mount(socket) {
      socket.pageTitle("HackerNews Live");
      socket.assign({
        feed: "top",
        searchQuery: "",
        stories: [],
        loading: true,
        refreshing: false,
        paused: false,
        pendingUpdates: 0,
        connectionMode: "connecting",
        apiError: null,
        lastUpdatedAt: null,
        updateTick: 0,
        rankMovesTotal: 0,
        activeStoryId: null,
        comments: AsyncResult.idle<HnCommentThread>(),
      });

      if (socket.connected) {
        const mode = startLiveUpdates(socket);
        socket.assign({ connectionMode: mode });
      }
    },

    handleParams(url, socket) {
      const rawFeed = url.searchParams.get("feed");
      const feed: HnFeedKind = isValidFeed(rawFeed) ? rawFeed : "top";
      const searchQuery = url.searchParams.get("q") ?? socket.context.searchQuery;
      const feedChanged = feed !== socket.context.feed;
      const tabLabel = HN_FEED_TABS.find((t) => t.id === feed)?.label ?? "Top";

      socket.pageTitle(`HackerNews Live · ${tabLabel}`);
      socket.assign({ feed, searchQuery });

      if (socket.connected && (feedChanged || socket.context.stories.length === 0)) {
        startFeedFetch(socket, { reset: feedChanged, feed });
      }
    },

    async handleEvent(event, socket) {
      const patchPath = normalizedBase ? routePath : socket.url.pathname || routePath;

      if (event.type === "select-feed") {
        const nextFeed: HnFeedKind = isValidFeed(event.feed) ? event.feed : "top";
        const params = new URLSearchParams({ feed: nextFeed });
        if (socket.context.searchQuery.trim().length > 0) {
          params.set("q", socket.context.searchQuery.trim());
        }
        await socket.pushPatch(patchPath, params);
      } else if (event.type === "search") {
        const nextQuery = typeof event.q === "string" ? event.q : "";
        socket.assign({ searchQuery: nextQuery });
      } else if (event.type === "clear-search") {
        socket.assign({ searchQuery: "" });
      } else if (event.type === "toggle-pause") {
        const nextPaused = !socket.context.paused;
        const conn = activeConnections.get(socket.id);
        if (conn) {
          conn.paused = nextPaused;
        }
        socket.assign({
          paused: nextPaused,
          pendingUpdates: nextPaused ? socket.context.pendingUpdates : 0,
        });
        if (!nextPaused && socket.connected) {
          startFeedFetch(socket, { reset: false });
        }
      } else if (event.type === "refresh-now") {
        if (socket.connected) {
          socket.assign({ pendingUpdates: 0 });
          startFeedFetch(socket, { reset: false });
        }
      } else if (event.type === "retry") {
        socket.assign({ apiError: null, connectionMode: "connecting" });
        if (socket.connected) {
          const mode = startLiveUpdates(socket);
          socket.assign({ connectionMode: mode });
          startFeedFetch(socket, { reset: socket.context.stories.length === 0 });
        }
      } else if (event.type === "open-comments") {
        const storyId = Number(event.id);
        const story = socket.context.stories.find((s) => s.id === storyId);
        if (!story) return;
        socket.assign({ activeStoryId: story.id });
        socket.assignAsync(
          "comments",
          async (signal) => ({
            comments: await fetchCommentTree(story, signal),
          }),
          {
            reset: true,
          }
        );
      } else if (event.type === "refresh-comments") {
        const activeId = socket.context.activeStoryId;
        const story = socket.context.stories.find((s) => s.id === activeId);
        if (!story) return;
        socket.assignAsync("comments", async (signal) => ({
          comments: await fetchCommentTree(story, signal),
        }));
      } else if (event.type === "close-comments") {
        socket.cancelAsync("comments");
        socket.assign({
          activeStoryId: null,
          comments: AsyncResult.idle<HnCommentThread>(),
        });
      }
    },

    handleInfo(info, socket) {
      if (info.type === "sse_connected") {
        socket.assign({ connectionMode: "sse" });
      } else if (info.type === "sse_update") {
        if (socket.context.paused) {
          socket.assign((ctx) => ({ pendingUpdates: ctx.pendingUpdates + 1 }));
          return;
        }
        startFeedFetch(socket, {
          reset: false,
          changedIds: info.changedIds.length > 0 ? info.changedIds : null,
        });
      } else if (info.type === "periodic_sync") {
        if (!socket.context.paused) {
          startFeedFetch(socket, { reset: false });
        }
      } else if (info.type === "sse_error") {
        socket.assign({
          connectionMode: "error",
          apiError: info.message || "Lost live connection to Hacker News Firebase API",
        });
      }
    },

    terminate(id) {
      cleanupConnection(id);
    },

    render(ctx) {
      const query = ctx.searchQuery.trim().toLowerCase();
      const visibleStories =
        query.length === 0
          ? ctx.stories
          : ctx.stories.filter(
              (story) =>
                story.title.toLowerCase().includes(query) ||
                story.by.toLowerCase().includes(query) ||
                (story.domain?.toLowerCase().includes(query) ?? false)
            );

      const activeStory =
        ctx.activeStoryId !== null
          ? ctx.stories.find((s) => s.id === ctx.activeStoryId) ?? null
          : null;

      const statusBadge =
        ctx.connectionMode === "error"
          ? {
              label: "API Error",
              dot: "bg-rose-500",
              pill: "border-rose-200 bg-rose-50 text-rose-700",
            }
          : ctx.paused
          ? {
              label: ctx.pendingUpdates > 0 ? `Paused · ${ctx.pendingUpdates} queued` : "Paused",
              dot: "bg-amber-500",
              pill: "border-amber-200 bg-amber-50 text-amber-800",
            }
          : ctx.connectionMode === "sse"
          ? {
              label: "Live SSE",
              dot: "bg-emerald-500 animate-pulse",
              pill: "border-brand/30 bg-teal-50 text-brand-dark",
            }
          : ctx.connectionMode === "polling"
          ? {
              label: "Live Polling",
              dot: "bg-brand animate-pulse",
              pill: "border-brand/30 bg-teal-50 text-brand-dark",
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
        <main id="showcase-hacker-news" class="space-y-5">
          <section class="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <div class="flex flex-wrap items-start justify-between gap-4">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2.5">
                  <h1 class="m-0 font-display text-2xl font-bold tracking-tight text-slate-900">
                    HackerNews <span class="text-brand">Live</span>
                  </h1>
                  <span
                    id="hn-connection-badge"
                    class={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${statusBadge.pill}`}>
                    <span class={`h-2 w-2 rounded-full ${statusBadge.dot}`} />
                    {statusBadge.label}
                  </span>
                </div>
                <p class="m-0 text-sm text-slate-600">
                  Real-time Firebase feed with Phoenix 1.2.18{" "}
                  <code class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-brand-dark">
                    km
                  </code>{" "}
                  keyed-move rank reordering, delta badges, and async threaded comment drawer.
                </p>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button
                  id="hn-toggle-pause"
                  type="button"
                  phx-click="toggle-pause"
                  class={
                    ctx.paused
                      ? "border-brand bg-brand text-white hover:border-brand-dark hover:bg-brand-dark"
                      : ""
                  }>
                  {ctx.paused ? "Resume Live" : "Pause Live"}
                </button>
                <button
                  id="hn-refresh-btn"
                  type="button"
                  phx-click={refreshClick}
                  disabled={ctx.loading}>
                  {ctx.refreshing ? "Syncing..." : "Refresh"}
                </button>
              </div>
            </div>

            <div class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-4">
              <nav
                id="hn-feed-tabs"
                aria-label="Hacker News feeds"
                class="inline-flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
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
                          ? "rounded-lg border-0 bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-dark shadow-xs ring-1 ring-brand/25"
                          : "rounded-lg border-0 bg-transparent px-3.5 py-1.5 text-xs font-semibold text-slate-600 shadow-none hover:bg-white/60 hover:text-slate-900"
                      }>
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              <form
                id="hn-search-form"
                phx-change="search"
                phx-submit="search"
                class="flex min-w-[240px] flex-1 items-center gap-2 sm:max-w-sm">
                <input
                  id="hn-search-input"
                  type="text"
                  name="q"
                  value={ctx.searchQuery}
                  phx-debounce="180"
                  placeholder="Filter by title, domain, or author..."
                  aria-label="Filter Hacker News stories"
                />
                {ctx.searchQuery.length > 0 ? (
                  <button
                    id="hn-clear-search"
                    type="button"
                    phx-click="clear-search"
                    class="shrink-0 px-2.5 py-2 text-xs">
                    Clear
                  </button>
                ) : null}
              </form>
            </div>

            <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div class="flex flex-wrap items-center gap-3">
                <span>
                  Showing <strong class="text-slate-800">{visibleStories.length}</strong> of{" "}
                  <strong class="text-slate-800">{ctx.stories.length}</strong> stories
                </span>
                <span>·</span>
                <span>
                  Keyed rank moves:{" "}
                  <strong id="hn-rank-moves" class="font-mono text-brand-dark">
                    {ctx.rankMovesTotal}
                  </strong>
                </span>
              </div>
              <span class="font-mono text-[11px] text-slate-500">
                Last sync: {formatClockTime(ctx.lastUpdatedAt)}
              </span>
            </div>
          </section>

          {ctx.apiError ? (
            <div
              id="hn-error-banner"
              role="alert"
              class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-900">
              <div class="space-y-0.5">
                <p class="m-0 font-semibold">Live API unavailable — check connection</p>
                <p class="m-0 font-mono text-xs text-rose-700">{ctx.apiError}</p>
              </div>
              <button
                id="hn-retry-btn"
                type="button"
                phx-click="retry"
                class="border-rose-300 bg-white text-rose-800 hover:border-rose-400 hover:bg-rose-100">
                Retry
              </button>
            </div>
          ) : null}

          <section class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            {ctx.loading && ctx.stories.length === 0 ? (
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
                {ctx.apiError
                  ? "No stories loaded yet. Click Retry once connectivity is restored."
                  : `No stories match "${ctx.searchQuery}".`}
              </div>
            ) : (
              <ol id="hn-stories-list" class="m-0 list-none divide-y divide-slate-100 p-0">
                {visibleStories.map((story) => {
                  const recentlyUpdated =
                    story.updatedTick > 0 &&
                    story.updatedTick === ctx.updateTick &&
                    ctx.updateTick > 1;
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

          {activeStory ? (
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
                    of={ctx.comments}
                    loading={
                      <div
                        id="hn-comments-loading"
                        class="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
                        <p class="m-0 font-medium text-slate-700">
                          Fetching live nested comments from Hacker News...
                        </p>
                        <div class="h-3 w-5/6 rounded bg-slate-100" />
                        <div class="h-3 w-2/3 rounded bg-slate-100" />
                      </div>
                    }
                    failed={(err) => (
                      <div
                        id="hn-comments-error"
                        class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
                        <p class="m-0 font-semibold">Live API unavailable — check connection</p>
                        <p class="mt-1 mb-3 font-mono text-xs text-rose-700">{err}</p>
                        <button
                          type="button"
                          phx-click="refresh-comments"
                          class="border-rose-300 bg-white text-xs text-rose-800">
                          Retry comments
                        </button>
                      </div>
                    )}>
                    {(thread, { reloading }) => (
                      <div class="space-y-3" aria-busy={reloading}>
                        <div class="flex items-center justify-between text-xs text-slate-500">
                          <span>
                            Loaded <strong>{thread.totalFetched}</strong> comments (up to depth{" "}
                            {MAX_COMMENT_DEPTH})
                          </span>
                          {reloading ? (
                            <span class="font-mono text-brand-dark">Refreshing...</span>
                          ) : null}
                        </div>
                        {thread.comments.length === 0 ? (
                          <p class="rounded-xl border border-slate-200 bg-white p-5 text-center text-sm text-slate-500">
                            No comments yet on this story.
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
          ) : null}
        </main>
      );
    },
  });
}

export const hackerNewsLiveView = createHackerNewsLiveView();
