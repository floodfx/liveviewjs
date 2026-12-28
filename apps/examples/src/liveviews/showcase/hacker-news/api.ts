import type { LiveViewSocket } from "liveviewjs";
import {
  HN_FEED_TABS,
  type HackerNewsContext,
  type HackerNewsInfos,
  type HnCommentNode,
  type HnCommentThread,
  type HnConnectionMode,
  type HnFeedKind,
  type HnStory,
} from "./types";

const HN_API_BASE = "https://hacker-news.firebaseio.com/v0";
const HN_UPDATES_URL = `${HN_API_BASE}/updates.json`;
const STORY_LIMIT = 30;
const SSE_DEBOUNCE_MS = 2500;
const PERIODIC_SYNC_MS = 18000;
const FALLBACK_POLL_MS = 12000;
export const MAX_COMMENT_DEPTH = 3;
const TOP_LEVEL_COMMENTS_LIMIT = 12;
const CHILD_COMMENTS_LIMIT = 4;
const GRANDCHILD_COMMENTS_LIMIT = 2;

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

export function isValidFeed(value: string | null | undefined): value is HnFeedKind {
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

export function formatRelativeTime(unixSeconds: number): string {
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

export function formatClockTime(timestampMs: number | null): string {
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

export async function fetchFeedSnapshot(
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

export async function fetchCommentTree(
  story: HnStory,
  signal: AbortSignal
): Promise<HnCommentThread> {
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

export function setConnectionPaused(id: string, paused: boolean): void {
  const conn = activeConnections.get(id);
  if (conn) {
    conn.paused = paused;
  }
}

export function cleanupConnection(id: string): void {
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

export function startLiveUpdates(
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
