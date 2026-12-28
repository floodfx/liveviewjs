import type { AsyncResult } from "liveviewjs";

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
