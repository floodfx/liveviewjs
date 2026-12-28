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
