import { createLiveView, type LiveViewSocket } from "liveviewjs";

const WIKIMEDIA_STREAM_URL = "https://stream.wikimedia.org/v2/stream/recentchange";
const SPARKLINE_WINDOW_SECONDS = 30;
const STREAM_TAIL_LIMIT = 40;
const FLUSH_INTERVAL_MS = 500;
const TOP_WIKIS_LIMIT = 8;
const MAX_BATCH_TAIL_INSERTS = 15;

export interface WikiEditItem {
  id: string;
  wiki: string;
  wikiLabel: string;
  serverName: string;
  title: string;
  titleUrl: string | null;
  user: string;
  bot: boolean;
  type: string;
  minor: boolean;
  byteDelta: number;
  comment: string;
  timestamp: number;
}

export interface WikiCountEntry {
  wiki: string;
  label: string;
  count: number;
}

export type DashboardConnectionStatus = "connecting" | "live" | "error";

export interface LiveDashboardContext {
  connectionStatus: DashboardConnectionStatus;
  transport: "sse" | "fetch-sse" | "none";
  apiError: string | null;
  paused: boolean;
  pausedDroppedCount: number;
  hideBots: boolean;
  filterInput: string;
  filterError: string | null;
  totalEvents: number;
  humanEvents: number;
  botEvents: number;
  editsPerSec: number;
  peakEditsPerSec: number;
  activeWikiCount: number;
  sparklineBuckets: number[];
  topWikis: WikiCountEntry[];
  tailCount: number;
  startedAt: number | null;
  lastEventAt: number | null;
}

export type LiveDashboardEvents =
  | { type: "toggle-pause" }
  | { type: "toggle-bots" }
  | { type: "update-filter"; filter?: string }
  | { type: "clear-filter" }
  | { type: "clear-tail" }
  | { type: "retry" };

export type LiveDashboardInfos =
  | { type: "stream_open"; transport: "sse" | "fetch-sse" }
  | { type: "stream_error"; message: string }
  | {
      type: "stream_flush";
      events: WikiEditItem[];
      tickSecond: boolean;
    };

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

function compileFilterMatcher(rawFilter: string): {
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

function formatClock(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function formatNumber(n: number): string {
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

function startWikimediaStream(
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

function buildSparklineGeometry(buckets: number[]) {
  const width = 600;
  const height = 152;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(5, ...buckets);
  const niceMax = Math.ceil(maxVal / 5) * 5;
  const stepX = buckets.length > 1 ? plotW / (buckets.length - 1) : plotW;

  const coords = buckets.map((val, idx) => {
    const x = padLeft + idx * stepX;
    const ratio = Math.min(1, val / niceMax);
    const y = padTop + plotH - ratio * plotH;
    return { x, y, val };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ");

  const baselineY = (padTop + plotH).toFixed(1);
  const areaPath =
    coords.length > 0
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baselineY} L${coords[0].x.toFixed(
          1
        )},${baselineY} Z`
      : "";

  const last = coords[coords.length - 1] ?? { x: padLeft, y: padTop + plotH, val: 0 };

  return {
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    plotW,
    plotH,
    niceMax,
    linePath,
    areaPath,
    last,
  };
}

function renderThroughputSparklineSvg(buckets: number[]) {
  const geo = buildSparklineGeometry(buckets);
  const midY = geo.padTop + geo.plotH / 2;
  const baseY = geo.padTop + geo.plotH;
  const rightX = geo.width - geo.padRight;

  return (
    <svg
      id="wiki-sparkline-svg"
      viewBox={`0 0 ${geo.width} ${geo.height}`}
      class="h-40 w-full overflow-visible"
      role="img"
      aria-label="Wikimedia edits per second over the last 30 seconds">
      <line
        x1={geo.padLeft}
        y1={geo.padTop}
        x2={rightX}
        y2={geo.padTop}
        stroke="#e2e8f0"
        strokeWidth="1"
      />
      <line
        x1={geo.padLeft}
        y1={midY}
        x2={rightX}
        y2={midY}
        stroke="#e2e8f0"
        strokeWidth="1"
        style="stroke-dasharray: 4 4;"
      />
      <line x1={geo.padLeft} y1={baseY} x2={rightX} y2={baseY} stroke="#cbd5e1" strokeWidth="1" />

      <text
        x={geo.padLeft - 6}
        y={geo.padTop + 4}
        fill="#64748b"
        style="font-size: 10px; text-anchor: end; font-family: ui-monospace, monospace;">
        {geo.niceMax}
      </text>
      <text
        x={geo.padLeft - 6}
        y={midY + 4}
        fill="#64748b"
        style="font-size: 10px; text-anchor: end; font-family: ui-monospace, monospace;">
        {Math.round(geo.niceMax / 2)}
      </text>
      <text
        x={geo.padLeft - 6}
        y={baseY + 4}
        fill="#64748b"
        style="font-size: 10px; text-anchor: end; font-family: ui-monospace, monospace;">
        0
      </text>

      {geo.areaPath ? <path d={geo.areaPath} fill="#0cafba" opacity="0.14" /> : null}
      {geo.linePath ? (
        <path
          d={geo.linePath}
          fill="none"
          stroke="#0cafba"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}

      <circle
        cx={geo.last.x.toFixed(1)}
        cy={geo.last.y.toFixed(1)}
        r="5.5"
        fill="#0cafba"
        opacity="0.22"
      />
      <circle
        cx={geo.last.x.toFixed(1)}
        cy={geo.last.y.toFixed(1)}
        r="3.2"
        fill="#09909a"
        stroke="#ffffff"
        strokeWidth="1.5"
      />

      <text
        x={geo.padLeft}
        y={geo.height - 6}
        fill="#94a3b8"
        style="font-size: 10px; font-family: ui-monospace, monospace;">
        -30s
      </text>
      <text
        x={geo.padLeft + geo.plotW / 3}
        y={geo.height - 6}
        fill="#94a3b8"
        style="font-size: 10px; text-anchor: middle; font-family: ui-monospace, monospace;">
        -20s
      </text>
      <text
        x={geo.padLeft + (geo.plotW * 2) / 3}
        y={geo.height - 6}
        fill="#94a3b8"
        style="font-size: 10px; text-anchor: middle; font-family: ui-monospace, monospace;">
        -10s
      </text>
      <text
        x={rightX}
        y={geo.height - 6}
        fill="#09909a"
        style="font-size: 10px; text-anchor: end; font-weight: 600; font-family: ui-monospace, monospace;">
        now
      </text>
    </svg>
  );
}

function renderTopWikisChartSvg(topWikis: WikiCountEntry[], totalEvents: number) {
  const width = 520;
  const rowHeight = 28;
  const height = Math.max(rowHeight * TOP_WIKIS_LIMIT, topWikis.length * rowHeight);
  const labelWidth = 112;
  const valueWidth = 74;
  const barMaxWidth = width - labelWidth - valueWidth - 12;
  const maxCount = Math.max(1, topWikis[0]?.count ?? 1);

  return (
    <svg
      id="wiki-top-projects-svg"
      viewBox={`0 0 ${width} ${height}`}
      class="w-full overflow-visible"
      role="img"
      aria-label="Top active Wikimedia projects bar chart">
      {topWikis.map((entry, idx) => {
        const y = idx * rowHeight + 4;
        const barWidth = Math.max(4, (entry.count / maxCount) * barMaxWidth);
        const pct = totalEvents > 0 ? Math.round((entry.count / totalEvents) * 100) : 0;
        const fill = idx === 0 ? "#09909a" : idx < 3 ? "#0cafba" : "#5eead4";

        return (
          <g key={entry.wiki}>
            <text
              x={labelWidth - 8}
              y={y + 14}
              fill="#334155"
              style="font-size: 11px; text-anchor: end; font-weight: 600; font-family: ui-monospace, monospace;">
              {entry.label.length > 14 ? `${entry.label.slice(0, 13)}…` : entry.label}
            </text>
            <rect x={labelWidth} y={y + 3} width={barMaxWidth} height="14" rx="4" fill="#f1f5f9" />
            <rect
              x={labelWidth}
              y={y + 3}
              width={barWidth.toFixed(1)}
              height="14"
              rx="4"
              fill={fill}
            />
            <text
              x={labelWidth + barMaxWidth + 8}
              y={y + 14}
              fill="#475569"
              style="font-size: 11px; font-family: ui-monospace, monospace;">
              {entry.count} ({pct}%)
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function eventTypeBadgeClass(type: string): string {
  if (type === "new") return "bg-emerald-100 text-emerald-800";
  if (type === "categorize") return "bg-indigo-100 text-indigo-800";
  if (type === "log") return "bg-slate-200 text-slate-700";
  return "bg-teal-50 text-brand-dark";
}

export function createLiveDashboardLiveView(_basePath: string = "") {
  return createLiveView<LiveDashboardContext, LiveDashboardEvents, LiveDashboardInfos>({
    mount(socket) {
      socket.pageTitle("Wikipedia Real-Time Firehose");
      socket.streamConfigure<WikiEditItem>("edits", {
        domId: (item) => `wiki-edit-${item.id}`,
      });
      socket.stream<WikiEditItem>("edits", [], { limit: STREAM_TAIL_LIMIT });

      socket.assign({
        connectionStatus: "connecting",
        transport: "none",
        apiError: null,
        paused: false,
        pausedDroppedCount: 0,
        hideBots: false,
        filterInput: "",
        filterError: null,
        totalEvents: 0,
        humanEvents: 0,
        botEvents: 0,
        editsPerSec: 0,
        peakEditsPerSec: 0,
        activeWikiCount: 0,
        sparklineBuckets: Array<number>(SPARKLINE_WINDOW_SECONDS).fill(0),
        topWikis: [],
        tailCount: 0,
        startedAt: null,
        lastEventAt: null,
      });

      if (socket.connected) {
        const transport = startWikimediaStream(socket);
        socket.assign({ transport, startedAt: Date.now() });
      }
    },

    handleEvent(event, socket) {
      if (event.type === "toggle-pause") {
        const nextPaused = !socket.context.paused;
        socket.assign({
          paused: nextPaused,
          pausedDroppedCount: nextPaused ? socket.context.pausedDroppedCount : 0,
        });
      } else if (event.type === "toggle-bots") {
        socket.assign((ctx) => ({ hideBots: !ctx.hideBots }));
      } else if (event.type === "update-filter") {
        const nextFilter = typeof event.filter === "string" ? event.filter : "";
        const { error } = compileFilterMatcher(nextFilter);
        socket.assign({ filterInput: nextFilter, filterError: error });
      } else if (event.type === "clear-filter") {
        socket.assign({ filterInput: "", filterError: null });
      } else if (event.type === "clear-tail") {
        socket.stream<WikiEditItem>("edits", [], { reset: true, limit: STREAM_TAIL_LIMIT });
        socket.assign({ tailCount: 0 });
      } else if (event.type === "retry") {
        const prevCounts = activeConnections.get(socket.id)?.wikiCounts;
        socket.assign({
          connectionStatus: "connecting",
          apiError: null,
        });
        if (socket.connected) {
          const transport = startWikimediaStream(socket, prevCounts);
          socket.assign({ transport });
        }
      }
    },

    handleInfo(info, socket) {
      if (info.type === "stream_open") {
        socket.assign({
          connectionStatus: "live",
          transport: info.transport,
          apiError: null,
          startedAt: socket.context.startedAt ?? Date.now(),
        });
      } else if (info.type === "stream_error") {
        socket.assign({
          connectionStatus: "error",
          apiError: info.message || "Unable to connect to Wikimedia RecentChanges EventStream",
        });
      } else if (info.type === "stream_flush") {
        const conn = activeConnections.get(socket.id);
        const batch = info.events;
        const ctx = socket.context;

        if (ctx.paused) {
          if (batch.length > 0) {
            socket.assign({
              connectionStatus: "live",
              apiError: null,
              pausedDroppedCount: ctx.pausedDroppedCount + batch.length,
            });
          }
          return;
        }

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

        if (info.tickSecond) {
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
        for (const item of toStream) {
          socket.streamInsert<WikiEditItem>("edits", item, {
            at: 0,
            limit: STREAM_TAIL_LIMIT,
          });
        }

        const topWikis = conn ? computeTopWikis(conn.wikiCounts) : ctx.topWikis;
        const activeWikiCount = conn ? conn.wikiCounts.size : ctx.activeWikiCount;

        socket.assign({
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
        });
      }
    },

    terminate(id) {
      cleanupConnection(id);
    },

    render(ctx, meta) {
      const humanPct =
        ctx.totalEvents > 0 ? Math.round((ctx.humanEvents / ctx.totalEvents) * 100) : 0;
      const botPct = ctx.totalEvents > 0 ? 100 - humanPct : 0;
      const topWikiLeader = ctx.topWikis[0]?.label ?? "—";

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
              label:
                ctx.transport === "fetch-sse" ? "Live Firehose (Fetch SSE)" : "Live Firehose SSE",
              dot: "bg-emerald-500 animate-pulse",
              pill: "border-brand/30 bg-teal-50 text-brand-dark",
            }
          : {
              label: "Connecting...",
              dot: "bg-slate-400 animate-pulse",
              pill: "border-slate-200 bg-slate-100 text-slate-600",
            };

      return (
        <main id="showcase-live-dashboard" class="space-y-5">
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
                    ctx.hideBots
                      ? "border-brand/50 bg-teal-50 text-brand-dark hover:bg-teal-100"
                      : ""
                  }>
                  {ctx.hideBots ? "Bots Hidden" : "Hide Bots"}
                </button>
              </div>
            </div>
          </section>

          {ctx.apiError ? (
            <div
              id="wiki-error-banner"
              role="alert"
              class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-900">
              <div class="space-y-0.5">
                <p class="m-0 font-semibold">Live API unavailable — check connection</p>
                <p class="m-0 font-mono text-xs text-rose-700">{ctx.apiError}</p>
              </div>
              <button
                id="wiki-retry-btn"
                type="button"
                phx-click="retry"
                class="border-rose-300 bg-white text-rose-800 hover:border-rose-400 hover:bg-rose-100">
                Retry
              </button>
            </div>
          ) : null}

          <section
            id="wiki-kpi-grid"
            aria-label="Real-time throughput metrics"
            class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <p class="m-0 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Edits / sec
              </p>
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
              <p class="m-0 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Total Events
              </p>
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
                <div
                  class="bg-slate-400 transition-all duration-300"
                  style={`width: ${botPct}%;`}
                />
              </div>
            </article>

            <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <p class="m-0 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Active Wikis
              </p>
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

          <section class="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-7">
              <div class="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 class="m-0 font-display text-base font-semibold text-slate-900">
                    Throughput Sparkline (Last 30s)
                  </h2>
                  <p class="m-0 text-xs text-slate-500">
                    Pure server-rendered SVG updated via LiveView diffs — zero client charting JS.
                  </p>
                </div>
                <span class="rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-dark">
                  {ctx.sparklineBuckets[ctx.sparklineBuckets.length - 1] ?? 0} /s
                </span>
              </div>
              {renderThroughputSparklineSvg(ctx.sparklineBuckets)}
            </article>

            <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-5">
              <div class="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 class="m-0 font-display text-base font-semibold text-slate-900">
                    Top Active Wikis
                  </h2>
                  <p class="m-0 text-xs text-slate-500">
                    Server-rendered SVG distribution across Wikimedia projects.
                  </p>
                </div>
                <span class="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-600">
                  Top {TOP_WIKIS_LIMIT}
                </span>
              </div>
              {ctx.topWikis.length === 0 ? (
                <div class="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                  Waiting for live Wikimedia events...
                </div>
              ) : (
                renderTopWikisChartSvg(ctx.topWikis, ctx.totalEvents)
              )}
            </article>
          </section>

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
                <button
                  id="wiki-clear-tail"
                  type="button"
                  phx-click="clear-tail"
                  class="px-3 py-2 text-xs">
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
              {meta.streams.edits.map(([domId, edit]: [string, WikiEditItem]) => (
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
        </main>
      );
    },
  });
}

export const liveDashboardLiveView = createLiveDashboardLiveView();
