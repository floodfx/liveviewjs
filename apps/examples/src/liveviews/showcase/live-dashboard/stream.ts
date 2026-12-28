import type { LiveViewSocket } from "liveviewjs";
import type {
  LiveDashboardContext,
  LiveDashboardInfos,
  WikiCountEntry,
  WikiEditItem,
} from "./types";

const WIKIMEDIA_STREAM_URL = "https://stream.wikimedia.org/v2/stream/recentchange";
export const SPARKLINE_WINDOW_SECONDS = 30;
export const STREAM_TAIL_LIMIT = 40;
const FLUSH_INTERVAL_MS = 500;
export const TOP_WIKIS_LIMIT = 8;
const MAX_BATCH_TAIL_INSERTS = 15;

interface WikimediaRawEvent {
  id?: number | string;
  meta?: {
    id?: string;
    dt?: string;
    domain?: string;
    uri?: string;
  };
  type?: string;
  title?: string;
  title_url?: string;
  comment?: string;
  timestamp?: number;
  user?: string;
  bot?: boolean;
  minor?: boolean;
  wiki?: string;
  server_name?: string;
  length?: {
    old?: number;
    new?: number;
  };
}

interface DashboardConnection {
  eventSource: EventSource | null;
  abortController: AbortController | null;
  flushTimer: ReturnType<typeof setInterval> | null;
  errorGraceTimer: ReturnType<typeof setTimeout> | null;
  pendingEvents: WikiEditItem[];
  wikiCounts: Map<string, number>;
  currentSecondCount: number;
  halfSecondFlip: boolean;
  seq: number;
  hasOpened: boolean;
  closed: boolean;
}

const activeConnections = new Map<string, DashboardConnection>();

function formatWikiLabel(wiki: string, serverName: string): string {
  if (wiki === "wikidatawiki") return "wikidata";
  if (wiki === "commonswiki") return "commons";
  if (wiki === "metawiki") return "meta.wiki";
  if (wiki.endsWith("wiki")) {
    const lang = wiki.slice(0, -4);
    if (lang.length > 0 && lang.length <= 6) {
      return `${lang}.wikipedia`;
    }
  }
  if (serverName) {
    return serverName.replace(/\.org$/, "");
  }
  return wiki || "unknown";
}

function sanitizeWikimediaUrl(
  rawUrl: string | undefined,
  serverName: string,
  title: string
): string | null {
  if (rawUrl && typeof rawUrl === "string") {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.toString();
      }
    } catch {
      // Fall back to constructing from serverName + title.
    }
  }
  if (serverName && title) {
    const cleanHost = serverName.replace(/[^a-zA-Z0-9.-]/g, "");
    if (cleanHost.includes(".")) {
      return `https://${cleanHost}/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
    }
  }
  return null;
}

function parseWikimediaPayload(rawJson: string, seq: number): WikiEditItem | null {
  try {
    const data = JSON.parse(rawJson) as WikimediaRawEvent;
    if (!data || typeof data !== "object") return null;
    const wiki = typeof data.wiki === "string" && data.wiki.length > 0 ? data.wiki : "unknown";
    const serverName = typeof data.server_name === "string" ? data.server_name : "";
    const title =
      typeof data.title === "string" && data.title.length > 0 ? data.title : "(untitled)";
    const user = typeof data.user === "string" && data.user.length > 0 ? data.user : "anonymous";
    const type = typeof data.type === "string" && data.type.length > 0 ? data.type : "edit";
    const oldLen = typeof data.length?.old === "number" ? data.length.old : 0;
    const newLen = typeof data.length?.new === "number" ? data.length.new : oldLen;
    const byteDelta = newLen - oldLen;
    const rawComment = typeof data.comment === "string" ? data.comment.trim() : "";
    const comment = rawComment.length > 140 ? `${rawComment.slice(0, 137)}...` : rawComment;
    const timestamp =
      typeof data.timestamp === "number" && Number.isFinite(data.timestamp)
        ? data.timestamp * 1000
        : Date.now();
    const rawId = data.meta?.id ?? data.id ?? `${timestamp}-${seq}`;
    const safeDomKey =
      String(rawId)
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 32) || String(seq);

    return {
      id: `${safeDomKey}-${seq}`,
      wiki,
      wikiLabel: formatWikiLabel(wiki, serverName),
      serverName,
      title,
      titleUrl: sanitizeWikimediaUrl(data.title_url, serverName, title),
      user,
      bot: Boolean(data.bot),
      type,
      minor: Boolean(data.minor),
      byteDelta,
      comment,
      timestamp,
    };
  } catch {
    return null;
  }
}

export function compileFilterMatcher(rawFilter: string): {
  matcher: ((item: WikiEditItem) => boolean) | null;
  error: string | null;
} {
  const trimmed = rawFilter.trim();
  if (trimmed.length === 0) {
    return { matcher: null, error: null };
  }

  let pattern = trimmed;
  let flags = "i";
  const slashMatch = /^\/(.+)\/([a-z]*)$/.exec(trimmed);
  if (slashMatch) {
    pattern = slashMatch[1];
    flags = slashMatch[2].replace(/[^gimsuy]/g, "") || "i";
  }

  try {
    const regex = new RegExp(pattern, flags);
    return {
      matcher: (item) =>
        regex.test(item.title) ||
        regex.test(item.wiki) ||
        regex.test(item.wikiLabel) ||
        regex.test(item.user) ||
        regex.test(item.comment) ||
        regex.test(item.type),
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid regular expression";
    return { matcher: null, error: message };
  }
}

export function formatClock(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

function computeTopWikis(wikiCounts: Map<string, number>): WikiCountEntry[] {
  return Array.from(wikiCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_WIKIS_LIMIT)
    .map(([wiki, count]) => ({
      wiki,
      label: formatWikiLabel(wiki, ""),
      count,
    }));
}

export function getPreservedWikiCounts(id: string): Map<string, number> | undefined {
  return activeConnections.get(id)?.wikiCounts;
}

export function aggregateStreamFlush(
  socketId: string,
  ctx: LiveDashboardContext,
  batch: WikiEditItem[],
  tickSecond: boolean
): {
  toStream: WikiEditItem[];
  nextAssigns: Partial<LiveDashboardContext>;
} {
  const conn = activeConnections.get(socketId);

  let humanInc = 0;
  let botInc = 0;
  for (const item of batch) {
    if (item.bot) {
      botInc += 1;
    } else {
      humanInc += 1;
    }
    if (conn) {
      conn.wikiCounts.set(item.wiki, (conn.wikiCounts.get(item.wiki) ?? 0) + 1);
      conn.currentSecondCount += 1;
    }
  }

  const nextBuckets = [...ctx.sparklineBuckets];
  let editsPerSec = ctx.editsPerSec;
  let peakEditsPerSec = ctx.peakEditsPerSec;

  if (tickSecond) {
    const secTotal = conn ? conn.currentSecondCount : batch.length;
    if (conn) {
      conn.currentSecondCount = 0;
    }
    nextBuckets.push(secTotal);
    if (nextBuckets.length > SPARKLINE_WINDOW_SECONDS) {
      nextBuckets.shift();
    }
    const trailingWindow = nextBuckets.slice(-5);
    const avg =
      trailingWindow.reduce((sum, val) => sum + val, 0) / Math.max(1, trailingWindow.length);
    editsPerSec = Math.round(avg * 10) / 10;
    peakEditsPerSec = Math.max(peakEditsPerSec, secTotal);
  }

  const { matcher } = compileFilterMatcher(ctx.filterInput);
  const matchingForTail: WikiEditItem[] = [];
  for (const item of batch) {
    if (ctx.hideBots && item.bot) continue;
    if (matcher && !matcher(item)) continue;
    matchingForTail.push(item);
  }

  const toStream = matchingForTail.slice(-MAX_BATCH_TAIL_INSERTS);
  const topWikis = conn ? computeTopWikis(conn.wikiCounts) : ctx.topWikis;
  const activeWikiCount = conn ? conn.wikiCounts.size : ctx.activeWikiCount;

  return {
    toStream,
    nextAssigns: {
      connectionStatus: "live",
      apiError: null,
      totalEvents: ctx.totalEvents + batch.length,
      humanEvents: ctx.humanEvents + humanInc,
      botEvents: ctx.botEvents + botInc,
      editsPerSec,
      peakEditsPerSec,
      activeWikiCount,
      sparklineBuckets: nextBuckets,
      topWikis,
      tailCount: Math.min(STREAM_TAIL_LIMIT, ctx.tailCount + toStream.length),
      lastEventAt: batch.length > 0 ? Date.now() : ctx.lastEventAt,
    },
  };
}

function safeSendInfo(
  conn: DashboardConnection,
  socket: LiveViewSocket<LiveDashboardContext, LiveDashboardInfos>,
  info: LiveDashboardInfos
): void {
  if (conn.closed) return;
  try {
    socket.sendInfo(info);
  } catch {
    // Ignore sends racing with socket close.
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
  if (conn.abortController) {
    try {
      conn.abortController.abort();
    } catch {
      // Ignore abort errors.
    }
    conn.abortController = null;
  }
  if (conn.flushTimer) {
    clearInterval(conn.flushTimer);
    conn.flushTimer = null;
  }
  if (conn.errorGraceTimer) {
    clearTimeout(conn.errorGraceTimer);
    conn.errorGraceTimer = null;
  }
  conn.pendingEvents = [];
  activeConnections.delete(id);
}

async function runFetchSseLoop(
  conn: DashboardConnection,
  socket: LiveViewSocket<LiveDashboardContext, LiveDashboardInfos>
): Promise<void> {
  const controller = new AbortController();
  conn.abortController = controller;

  try {
    const response = await fetch(WIKIMEDIA_STREAM_URL, {
      signal: controller.signal,
      headers: {
        Accept: "text/event-stream",
      },
    });
    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status} from Wikimedia EventStreams`);
    }

    conn.hasOpened = true;
    safeSendInfo(conn, socket, { type: "stream_open", transport: "fetch-sse" });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (!conn.closed) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIdx = buffer.indexOf("\n");
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).replace(/\r$/, "");
        buffer = buffer.slice(newlineIdx + 1);
        if (line.startsWith("data:")) {
          const payload = line.slice(5).trim();
          if (payload.length > 0) {
            const parsed = parseWikimediaPayload(payload, ++conn.seq);
            if (parsed) {
              conn.pendingEvents.push(parsed);
            }
          }
        }
        newlineIdx = buffer.indexOf("\n");
      }
    }

    if (!conn.closed) {
      safeSendInfo(conn, socket, {
        type: "stream_error",
        message: "Wikimedia RecentChanges stream closed unexpectedly",
      });
    }
  } catch (err) {
    if (conn.closed || controller.signal.aborted) return;
    const message = err instanceof Error ? err.message : String(err);
    safeSendInfo(conn, socket, {
      type: "stream_error",
      message: message || "Unable to connect to Wikimedia EventStreams",
    });
  }
}

export function startWikimediaStream(
  socket: LiveViewSocket<LiveDashboardContext, LiveDashboardInfos>,
  preserveWikiCounts?: Map<string, number>
): "sse" | "fetch-sse" {
  cleanupConnection(socket.id);

  const conn: DashboardConnection = {
    eventSource: null,
    abortController: null,
    flushTimer: null,
    errorGraceTimer: null,
    pendingEvents: [],
    wikiCounts: preserveWikiCounts ? new Map(preserveWikiCounts) : new Map<string, number>(),
    currentSecondCount: 0,
    halfSecondFlip: false,
    seq: 0,
    hasOpened: false,
    closed: false,
  };
  activeConnections.set(socket.id, conn);

  conn.flushTimer = setInterval(() => {
    if (conn.closed) return;
    conn.halfSecondFlip = !conn.halfSecondFlip;
    const tickSecond = conn.halfSecondFlip;
    const batch = conn.pendingEvents;
    conn.pendingEvents = [];

    if (batch.length > 0 || (tickSecond && conn.hasOpened)) {
      safeSendInfo(conn, socket, {
        type: "stream_flush",
        events: batch,
        tickSecond,
      });
    }
  }, FLUSH_INTERVAL_MS);

  if (typeof EventSource === "function") {
    try {
      const es = new EventSource(WIKIMEDIA_STREAM_URL);
      conn.eventSource = es;

      es.addEventListener("open", () => {
        if (conn.closed) return;
        conn.hasOpened = true;
        if (conn.errorGraceTimer) {
          clearTimeout(conn.errorGraceTimer);
          conn.errorGraceTimer = null;
        }
        safeSendInfo(conn, socket, { type: "stream_open", transport: "sse" });
      });

      es.addEventListener("message", (ev: MessageEvent) => {
        if (conn.closed || typeof ev.data !== "string") return;
        if (!conn.hasOpened) {
          conn.hasOpened = true;
          safeSendInfo(conn, socket, { type: "stream_open", transport: "sse" });
        }
        if (conn.errorGraceTimer) {
          clearTimeout(conn.errorGraceTimer);
          conn.errorGraceTimer = null;
        }
        const parsed = parseWikimediaPayload(ev.data, ++conn.seq);
        if (parsed) {
          conn.pendingEvents.push(parsed);
        }
      });

      es.addEventListener("error", () => {
        if (conn.closed) return;
        if (es.readyState === EventSource.CLOSED || !conn.hasOpened) {
          safeSendInfo(conn, socket, {
            type: "stream_error",
            message: "Unable to connect to Wikimedia RecentChanges EventStream",
          });
        } else if (!conn.errorGraceTimer) {
          conn.errorGraceTimer = setTimeout(() => {
            conn.errorGraceTimer = null;
            if (!conn.closed && es.readyState !== EventSource.OPEN) {
              safeSendInfo(conn, socket, {
                type: "stream_error",
                message: "Wikimedia RecentChanges EventStream interrupted",
              });
            }
          }, 4000);
        }
      });

      return "sse";
    } catch {
      // Fall through to fetch SSE reader if EventSource construction throws.
    }
  }

  void runFetchSseLoop(conn, socket);
  return "fetch-sse";
}
