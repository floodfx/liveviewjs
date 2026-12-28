import { AsyncResult, createLiveView, type LiveViewSocket } from "liveviewjs";
import { normalizeBasePath, withBasePath } from "../../../galleryBasePath";
import {
  cleanupConnection,
  fetchCommentTree,
  fetchFeedSnapshot,
  isValidFeed,
  setConnectionPaused,
  startLiveUpdates,
} from "./api";
import {
  HackerNewsCommentDrawer,
  HackerNewsErrorBanner,
  HackerNewsHeader,
  HackerNewsStoryList,
} from "./components";
import {
  HN_FEED_TABS,
  type HackerNewsContext,
  type HackerNewsEvents,
  type HackerNewsInfos,
  type HnCommentThread,
  type HnFeedKind,
} from "./types";

export {
  HN_FEED_TABS,
  type HackerNewsContext,
  type HackerNewsEvents,
  type HackerNewsInfos,
  type HnCommentNode,
  type HnCommentThread,
  type HnConnectionMode,
  type HnFeedKind,
  type HnFeedTab,
  type HnStory,
} from "./types";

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
        setConnectionPaused(socket.id, nextPaused);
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

      return (
        <main id="showcase-hacker-news" class="space-y-5">
          <HackerNewsHeader ctx={ctx} visibleCount={visibleStories.length} />
          {ctx.apiError ? <HackerNewsErrorBanner apiError={ctx.apiError} /> : null}
          <HackerNewsStoryList
            visibleStories={visibleStories}
            totalStories={ctx.stories.length}
            loading={ctx.loading}
            apiError={ctx.apiError}
            searchQuery={ctx.searchQuery}
            updateTick={ctx.updateTick}
          />
          {activeStory ? (
            <HackerNewsCommentDrawer activeStory={activeStory} comments={ctx.comments} />
          ) : null}
        </main>
      );
    },
  });
}

export const hackerNewsLiveView = createHackerNewsLiveView();
