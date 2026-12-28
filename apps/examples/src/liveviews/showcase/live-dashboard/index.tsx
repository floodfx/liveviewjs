import { createLiveView } from "liveviewjs";
import { DashboardChartsSection } from "./charts";
import {
  DashboardEditTail,
  DashboardErrorBanner,
  DashboardHeader,
  DashboardKpiGrid,
} from "./components";
import {
  aggregateStreamFlush,
  cleanupConnection,
  compileFilterMatcher,
  getPreservedWikiCounts,
  SPARKLINE_WINDOW_SECONDS,
  startWikimediaStream,
  STREAM_TAIL_LIMIT,
} from "./stream";
import type {
  LiveDashboardContext,
  LiveDashboardEvents,
  LiveDashboardInfos,
  WikiEditItem,
} from "./types";

export type {
  DashboardConnectionStatus,
  LiveDashboardContext,
  LiveDashboardEvents,
  LiveDashboardInfos,
  WikiCountEntry,
  WikiEditItem,
} from "./types";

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
        const prevCounts = getPreservedWikiCounts(socket.id);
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

        const { toStream, nextAssigns } = aggregateStreamFlush(
          socket.id,
          ctx,
          batch,
          info.tickSecond
        );

        for (const item of toStream) {
          socket.streamInsert<WikiEditItem>("edits", item, {
            at: 0,
            limit: STREAM_TAIL_LIMIT,
          });
        }

        socket.assign(nextAssigns);
      }
    },

    terminate(id) {
      cleanupConnection(id);
    },

    render(ctx, meta) {
      return (
        <main id="showcase-live-dashboard" class="space-y-5">
          <DashboardHeader ctx={ctx} />
          {ctx.apiError ? <DashboardErrorBanner apiError={ctx.apiError} /> : null}
          <DashboardKpiGrid ctx={ctx} />
          <DashboardChartsSection
            sparklineBuckets={ctx.sparklineBuckets}
            topWikis={ctx.topWikis}
            totalEvents={ctx.totalEvents}
          />
          <DashboardEditTail ctx={ctx} editsStream={meta.streams.edits} />
        </main>
      );
    },
  });
}

export const liveDashboardLiveView = createLiveDashboardLiveView();
