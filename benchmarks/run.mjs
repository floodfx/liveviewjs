#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = resolve(__dirname, "..");
const DIST_INDEX = resolve(ROOT_DIR, "packages/liveviewjs/dist/index.mjs");
const DIST_WEB = resolve(ROOT_DIR, "packages/liveviewjs/dist/web.mjs");
const DIST_VITE = resolve(ROOT_DIR, "packages/liveviewjs/dist/vite.mjs");
const PKG_JSON = resolve(ROOT_DIR, "packages/liveviewjs/package.json");
const RESULTS_JSON_PATH = resolve(__dirname, "results.json");
const RESULTS_MD_PATH = resolve(__dirname, "RESULTS.md");

const JSON_START_MARKER = "__LIVEVIEWJS_BENCH_RESULT_START__";
const JSON_END_MARKER = "__LIVEVIEWJS_BENCH_RESULT_END__";

const BENCH_CONFIG = {
  tableRows: 200,
  backingRows: 220,
  ssrRuns: 5,
  ssrWarmup: {
    counterTsx: 500,
    dataTable200Tsx: 50,
    counterFullHttpSsr: 100,
  },
  ssrIterations: {
    counterTsx: 5000,
    dataTable200Tsx: 300,
    counterFullHttpSsr: 400,
  },
  eventDiffRuns: 5,
  eventDiffWarmup: {
    counterStep: 200,
    singleRowUpdate200: 100,
    sortAndFilter200: 20,
  },
  eventDiffIterations: {
    counterStep: 1000,
    singleRowUpdate200: 300,
    sortAndFilter200: 60,
  },
  memorySockets: 1000,
  memoryEventsPerSocket: 5,
};

function round(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1));
  return sortedValues[idx];
}

function summarizeDurationsMs(samplesMs) {
  const sorted = samplesMs.slice().sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < sorted.length; i++) sum += sorted[i];
  const meanMs = sum / sorted.length;
  const p50Ms = percentile(sorted, 50);
  const p95Ms = percentile(sorted, 95);
  const p99Ms = percentile(sorted, 99);
  return {
    samples: sorted.length,
    meanMs: round(meanMs, 4),
    p50Ms: round(p50Ms, 4),
    p95Ms: round(p95Ms, 4),
    p99Ms: round(p99Ms, 4),
    meanUs: round(meanMs * 1000, 1),
    p50Us: round(p50Ms * 1000, 1),
    p95Us: round(p95Ms * 1000, 1),
    p99Us: round(p99Ms * 1000, 1),
  };
}

async function forceGc() {
  if (typeof globalThis.Bun?.gc === "function") {
    globalThis.Bun.gc(true);
    await new Promise((r) => setTimeout(r, 15));
    globalThis.Bun.gc(true);
    return true;
  }
  if (typeof globalThis.gc === "function") {
    globalThis.gc();
    await new Promise((r) => setTimeout(r, 15));
    globalThis.gc();
    return true;
  }
  return false;
}

// Deterministic fixed dataset (zero randomness across runs/machines)
const REGIONS = ["us-east", "us-west", "eu-west", "ap-south"];
const ACTIVE_STATUSES = ["healthy", "healthy", "healthy", "degraded", "scaling"];

function createFixedDataset(totalRows = BENCH_CONFIG.backingRows, activeRows = BENCH_CONFIG.tableRows) {
  const rows = [];
  for (let i = 0; i < totalRows; i++) {
    const isArchived = i >= activeRows;
    rows.push({
      id: `svc-${String(i + 1).padStart(3, "0")}`,
      name: `service-${String(i + 1).padStart(3, "0")}`,
      region: REGIONS[i % REGIONS.length],
      rps: 1000 + ((i * 73) % 9000),
      latencyMs: 5 + ((i * 19) % 120),
      status: isArchived ? "archived" : ACTIVE_STATUSES[i % ACTIVE_STATUSES.length],
    });
  }
  return rows;
}

const TSX_TEMPLATES_SOURCE = `
export function renderCounter(ctx) {
  return (
    <main id="counter" className="counter-card">
      <h1>LiveViewJS Counter</h1>
      <p className="subtitle">Server-rendered state over WebSockets</p>
      <output id="count">{ctx.count}</output>
      <div className="controls">
        <button type="button" phx-click="dec">-</button>
        <button type="button" phx-click="inc">+</button>
      </div>
    </main>
  );
}

export function renderDataTable(ctx) {
  return (
    <section id="metrics-table" data-sort={ctx.sortBy} data-filter={ctx.filter}>
      <header>
        <h2>Service Fleet</h2>
        <span id="row-count">{ctx.visibleRows.length}</span>
      </header>
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>Service</th>
            <th>Region</th>
            <th>RPS</th>
            <th>Latency</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {ctx.visibleRows.map((row) => (
            <tr id={row.id} key={row.id} data-status={row.status}>
              <td>{row.id}</td>
              <td>{row.name}</td>
              <td>{row.region}</td>
              <td>{row.rps}</td>
              <td>{row.latencyMs}ms</td>
              <td>{row.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
`;

class InMemoryWsAdaptor {
  constructor() {
    this.lastSent = "";
    this.sentCount = 0;
    this.closed = false;
    this._msgListener = null;
    this._closeListener = null;
  }

  send(message) {
    this.lastSent = message;
    this.sentCount += 1;
  }

  subscribeToMessages(listener) {
    this._msgListener = listener;
  }

  subscribeToClose(listener) {
    this._closeListener = listener;
  }

  isClosed() {
    return this.closed;
  }

  async receiveText(text) {
    await this._msgListener(Buffer.from(text, "utf8"), false);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this._closeListener?.();
  }
}

async function runRuntimeBenchmarks() {
  const totalStart = performance.now();
  const isBun = typeof globalThis.Bun !== "undefined";
  const runtimeName = isBun ? "bun" : "node";
  const runtimeVersion = isBun ? globalThis.Bun.version : process.version;

  const liveview = await import(DIST_INDEX);
  const { WebHmacSerDe } = await import(DIST_WEB);
  const { compileTsxToLiveView } = await import(DIST_VITE);

  const {
    createLiveView,
    handleHttpLiveView,
    html,
    __jsxAttr,
    __jsxChild,
    WsHandler,
    SingleProcessPubSub,
    MemoryFileSystemAdaptor,
    SessionFlashAdaptor,
    DEFAULT_LIVEVIEW_VERSION,
  } = liveview;

  // Compile real TSX templates once using LiveViewJS's production static-hoisting TSX compiler
  const compiledTsx = compileTsxToLiveView(TSX_TEMPLATES_SOURCE, "benchmarks.tsx")
    .code.replace(/^import\s+\{[^}]*\}\s+from\s+"liveviewjs";\n/, "")
    .replaceAll("export function ", "function ");

  const { renderCounter, renderDataTable } = new Function(
    "html",
    "__jsxChild",
    "__jsxAttr",
    `${compiledTsx}\nreturn { renderCounter, renderDataTable };`,
  )(html, __jsxChild, __jsxAttr);

  const backingRows = createFixedDataset(BENCH_CONFIG.backingRows, BENCH_CONFIG.tableRows);
  const active200Rows = backingRows.filter((row) => row.status !== "archived");

  const counterView = createLiveView({
    mount(socket) {
      socket.assign({ count: 0 });
    },
    handleEvent(event, socket) {
      if (event.type === "inc") {
        socket.assign({ count: socket.context.count + 1 });
      } else if (event.type === "dec") {
        socket.assign({ count: socket.context.count - 1 });
      }
    },
    render: (ctx) => renderCounter(ctx),
  });

  const dataTableView = createLiveView({
    mount(socket) {
      const visibleRows = backingRows.filter((row) => row.status !== "archived");
      socket.assign({
        allRows: backingRows,
        visibleRows,
        sortBy: "id-asc",
        filter: "active",
        tick: 0,
      });
    },
    handleEvent(event, socket) {
      if (event.type === "update_row") {
        const idx = Number(event.index ?? 42);
        const nextTick = socket.context.tick + 1;
        const visibleRows = socket.context.visibleRows.slice();
        const target = visibleRows[idx];
        visibleRows[idx] = {
          ...target,
          rps: target.rps + 1,
          latencyMs: 10 + (nextTick % 45),
        };
        socket.assign({ visibleRows, tick: nextTick });
      } else if (event.type === "sort_filter") {
        const nextSort = socket.context.sortBy === "rps-desc" ? "latency-asc" : "rps-desc";
        const filtered = socket.context.allRows.filter((row) => row.status !== "archived");
        if (nextSort === "rps-desc") {
          filtered.sort((a, b) => b.rps - a.rps || a.id.localeCompare(b.id));
        } else {
          filtered.sort((a, b) => a.latencyMs - b.latencyMs || a.id.localeCompare(b.id));
        }
        socket.assign({
          sortBy: nextSort,
          filter: "active",
          visibleRows: filtered,
        });
      }
    },
    render: (ctx) => renderDataTable(ctx),
  });

  const serDe = new WebHmacSerDe("liveviewjs-benchmark-secret-key-2026-deterministic");
  const csrfToken = "bench-csrf-token-0001";
  const pageRenderer = (pageTitle, csrf, content) => html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="csrf-token" content="${csrf}" />
        <title>${pageTitle.title}</title>
      </head>
      <body>
        ${content}
      </body>
    </html>`;

  // ---------------------------------------------------------------------------
  // 1. SSR Throughput
  // ---------------------------------------------------------------------------
  function measureSyncThroughput(fn, warmupCount, iterationsPerRun, runs) {
    let lastHtml = "";
    let sink = 0;
    for (let i = 0; i < warmupCount; i++) {
      lastHtml = fn(i);
      sink += lastHtml.length;
    }
    let totalMs = 0;
    const totalOps = iterationsPerRun * runs;
    for (let run = 0; run < runs; run++) {
      const start = performance.now();
      for (let i = 0; i < iterationsPerRun; i++) {
        lastHtml = fn(i);
        sink += lastHtml.length;
      }
      totalMs += performance.now() - start;
    }
    if (sink === -1) throw new Error("unreachable");
    const meanMs = totalMs / totalOps;
    return {
      runs,
      iterationsPerRun,
      rendersPerSec: Math.round(totalOps / (totalMs / 1000)),
      meanMs: round(meanMs, 4),
      meanUs: round(meanMs * 1000, 2),
      htmlBytes: Buffer.byteLength(lastHtml, "utf8"),
    };
  }

  async function measureAsyncThroughput(fn, warmupCount, iterationsPerRun, runs) {
    let lastHtml = "";
    let sink = 0;
    for (let i = 0; i < warmupCount; i++) {
      lastHtml = await fn(i);
      sink += lastHtml.length;
    }
    let totalMs = 0;
    const totalOps = iterationsPerRun * runs;
    for (let run = 0; run < runs; run++) {
      const start = performance.now();
      for (let i = 0; i < iterationsPerRun; i++) {
        lastHtml = await fn(i);
        sink += lastHtml.length;
      }
      totalMs += performance.now() - start;
    }
    if (sink === -1) throw new Error("unreachable");
    const meanMs = totalMs / totalOps;
    return {
      runs,
      iterationsPerRun,
      rendersPerSec: Math.round(totalOps / (totalMs / 1000)),
      meanMs: round(meanMs, 4),
      meanUs: round(meanMs * 1000, 2),
      htmlBytes: Buffer.byteLength(lastHtml, "utf8"),
    };
  }

  const counterSsr = measureSyncThroughput(
    (i) => renderCounter({ count: i }).toString(),
    BENCH_CONFIG.ssrWarmup.counterTsx,
    BENCH_CONFIG.ssrIterations.counterTsx,
    BENCH_CONFIG.ssrRuns,
  );

  const tableSsrCtx = { sortBy: "id-asc", filter: "active", visibleRows: active200Rows };
  const dataTableSsr = measureSyncThroughput(
    () => renderDataTable(tableSsrCtx).toString(),
    BENCH_CONFIG.ssrWarmup.dataTable200Tsx,
    BENCH_CONFIG.ssrIterations.dataTable200Tsx,
    BENCH_CONFIG.ssrRuns,
  );

  const requestUrl = new URL("http://127.0.0.1:4000/counter");
  const counterHttpSsr = await measureAsyncThroughput(
    async (i) => {
      const htmlDoc = await handleHttpLiveView(
        () => `bench-${i}`,
        () => csrfToken,
        counterView,
        {
          getSessionData: () => ({ _csrf_token: csrfToken }),
          getRequestUrl: () => requestUrl,
          getRequestPath: () => "/counter",
          onRedirect: () => {},
          getSerDe: () => serDe,
        },
        pageRenderer,
        {},
        { title: "Counter" },
      );
      return htmlDoc ?? "";
    },
    BENCH_CONFIG.ssrWarmup.counterFullHttpSsr,
    BENCH_CONFIG.ssrIterations.counterFullHttpSsr,
    BENCH_CONFIG.ssrRuns,
  );

  // ---------------------------------------------------------------------------
  // 2. Event -> Diff Latency (via real WsHandler in-memory)
  // ---------------------------------------------------------------------------
  const sharedRouter = {
    "/counter": counterView,
    "/table": dataTableView,
  };
  const sharedFileSys = new MemoryFileSystemAdaptor();
  const sharedFlash = new SessionFlashAdaptor();
  const sharedPubSub = new SingleProcessPubSub();

  const serializedSession = await serDe.serialize({ _csrf_token: csrfToken });
  const serializedStatics = await serDe.serialize({
    v: DEFAULT_LIVEVIEW_VERSION,
    id: "phx-bench-view",
  });

  async function createJoinedSocket(routePath, viewId = "phx-bench-view") {
    const ws = new InMemoryWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: sharedRouter,
      fileSysAdaptor: sharedFileSys,
      flashAdaptor: sharedFlash,
      pubSub: sharedPubSub,
    });
    const joinFrame = JSON.stringify([
      "1",
      "1",
      `lv:${viewId}`,
      "phx_join",
      {
        url: `http://127.0.0.1:4000${routePath}`,
        params: { _csrf_token: csrfToken },
        session: serializedSession,
        static: serializedStatics,
      },
    ]);
    await ws.receiveText(joinFrame);
    if (!ws.lastSent.includes('"status":"ok"')) {
      throw new Error(`phx_join failed for ${routePath}: ${ws.lastSent}`);
    }
    return { ws, handler, topic: `lv:${viewId}` };
  }

  async function measureEventDiff(routePath, eventName, eventValue, warmupCount, iterationsPerRun, runs) {
    const { ws, topic } = await createJoinedSocket(routePath);
    let ref = 2;

    const sendEvent = async () => {
      const frame = JSON.stringify([
        "1",
        String(ref++),
        topic,
        "event",
        { type: "click", event: eventName, value: eventValue },
      ]);
      await ws.receiveText(frame);
      return ws.lastSent;
    };

    let sampleFrame = "";
    for (let i = 0; i < warmupCount; i++) {
      sampleFrame = await sendEvent();
    }

    const samplesMs = [];
    for (let run = 0; run < runs; run++) {
      for (let i = 0; i < iterationsPerRun; i++) {
        const frameText = JSON.stringify([
          "1",
          String(ref++),
          topic,
          "event",
          { type: "click", event: eventName, value: eventValue },
        ]);
        const t0 = performance.now();
        await ws.receiveText(frameText);
        const dt = performance.now() - t0;
        samplesMs.push(dt);
        sampleFrame = ws.lastSent;
      }
    }

    ws.close();
    return {
      stats: summarizeDurationsMs(samplesMs),
      sampleFrame,
    };
  }

  const counterStepBench = await measureEventDiff(
    "/counter",
    "inc",
    {},
    BENCH_CONFIG.eventDiffWarmup.counterStep,
    BENCH_CONFIG.eventDiffIterations.counterStep,
    BENCH_CONFIG.eventDiffRuns,
  );

  const singleRowBench = await measureEventDiff(
    "/table",
    "update_row",
    { index: "42" },
    BENCH_CONFIG.eventDiffWarmup.singleRowUpdate200,
    BENCH_CONFIG.eventDiffIterations.singleRowUpdate200,
    BENCH_CONFIG.eventDiffRuns,
  );

  const sortFilterBench = await measureEventDiff(
    "/table",
    "sort_filter",
    {},
    BENCH_CONFIG.eventDiffWarmup.sortAndFilter200,
    BENCH_CONFIG.eventDiffIterations.sortAndFilter200,
    BENCH_CONFIG.eventDiffRuns,
  );

  // ---------------------------------------------------------------------------
  // 3. Wire Payload Size (UTF-8 bytes)
  // ---------------------------------------------------------------------------
  const counterDiffBytes = Buffer.byteLength(counterStepBench.sampleFrame, "utf8");
  const counterJsonBytes = Buffer.byteLength(JSON.stringify({ count: 5201 }), "utf8");
  const counterHtmlBytes = Buffer.byteLength(renderCounter({ count: 5201 }).toString(), "utf8");

  const singleRowDiffBytes = Buffer.byteLength(singleRowBench.sampleFrame, "utf8");
  const tableJsonRowsBytes = Buffer.byteLength(
    JSON.stringify({ sortBy: "id-asc", filter: "active", rows: active200Rows }),
    "utf8",
  );
  const tableFullHtmlBytes = Buffer.byteLength(renderDataTable(tableSsrCtx).toString(), "utf8");

  const sortFilterDiffBytes = Buffer.byteLength(sortFilterBench.sampleFrame, "utf8");

  const wirePayload = {
    counterStep: {
      diffFrameBytes: counterDiffBytes,
      jsonStateBytes: counterJsonBytes,
      fullHtmlBytes: counterHtmlBytes,
      vsHtmlReductionPct: round((1 - counterDiffBytes / counterHtmlBytes) * 100, 2),
      sampleFrame: counterStepBench.sampleFrame,
    },
    singleRowUpdate200: {
      diffFrameBytes: singleRowDiffBytes,
      jsonRowsBytes: tableJsonRowsBytes,
      fullHtmlBytes: tableFullHtmlBytes,
      vsJsonReductionPct: round((1 - singleRowDiffBytes / tableJsonRowsBytes) * 100, 2),
      vsHtmlReductionPct: round((1 - singleRowDiffBytes / tableFullHtmlBytes) * 100, 2),
      sampleFrame: singleRowBench.sampleFrame,
    },
    sortAndFilter200: {
      diffFrameBytes: sortFilterDiffBytes,
      jsonRowsBytes: tableJsonRowsBytes,
      fullHtmlBytes: tableFullHtmlBytes,
      vsJsonReductionPct: round((1 - sortFilterDiffBytes / tableJsonRowsBytes) * 100, 2),
      vsHtmlReductionPct: round((1 - sortFilterDiffBytes / tableFullHtmlBytes) * 100, 2),
    },
  };

  return {
    runtime: runtimeName,
    version: runtimeVersion,
    elapsedMs: round(performance.now() - totalStart, 1),
    ssr: {
      counterTsx: counterSsr,
      dataTable200Tsx: dataTableSsr,
      counterFullHttpSsr: counterHttpSsr,
    },
    eventToDiff: {
      counterStep: counterStepBench.stats,
      singleRowUpdate200: singleRowBench.stats,
      sortAndFilter200: sortFilterBench.stats,
    },
    wirePayload,
  };
}

async function runMemoryBenchmark() {
  const start = performance.now();
  const liveview = await import(DIST_INDEX);
  const { WebHmacSerDe } = await import(DIST_WEB);
  const { compileTsxToLiveView } = await import(DIST_VITE);

  const {
    createLiveView,
    html,
    __jsxAttr,
    __jsxChild,
    WsHandler,
    SingleProcessPubSub,
    MemoryFileSystemAdaptor,
    SessionFlashAdaptor,
    DEFAULT_LIVEVIEW_VERSION,
  } = liveview;

  const compiledTsx = compileTsxToLiveView(TSX_TEMPLATES_SOURCE, "benchmarks.tsx")
    .code.replace(/^import\s+\{[^}]*\}\s+from\s+"liveviewjs";\n/, "")
    .replaceAll("export function ", "function ");

  const { renderCounter } = new Function(
    "html",
    "__jsxChild",
    "__jsxAttr",
    `${compiledTsx}\nreturn { renderCounter };`,
  )(html, __jsxChild, __jsxAttr);

  const counterView = createLiveView({
    mount(socket) {
      socket.assign({ count: 0 });
    },
    handleEvent(event, socket) {
      if (event.type === "inc") {
        socket.assign({ count: socket.context.count + 1 });
      }
    },
    render: (ctx) => renderCounter(ctx),
  });

  const serDe = new WebHmacSerDe("liveviewjs-benchmark-secret-key-2026-deterministic");
  const csrfToken = "bench-csrf-token-0001";
  const serializedSession = await serDe.serialize({ _csrf_token: csrfToken });
  const serializedStatics = await serDe.serialize({
    v: DEFAULT_LIVEVIEW_VERSION,
    id: "phx-bench-view",
  });
  const sharedRouter = { "/counter": counterView };
  const sharedFileSys = new MemoryFileSystemAdaptor();
  const sharedFlash = new SessionFlashAdaptor();
  const sharedPubSub = new SingleProcessPubSub();

  async function createJoinedCounterSocket(viewId) {
    const ws = new InMemoryWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: sharedRouter,
      fileSysAdaptor: sharedFileSys,
      flashAdaptor: sharedFlash,
      pubSub: sharedPubSub,
    });
    const joinFrame = JSON.stringify([
      "1",
      "1",
      `lv:${viewId}`,
      "phx_join",
      {
        url: "http://127.0.0.1:4000/counter",
        params: { _csrf_token: csrfToken },
        session: serializedSession,
        static: serializedStatics,
      },
    ]);
    await ws.receiveText(joinFrame);
    if (!ws.lastSent.includes('"status":"ok"')) {
      throw new Error(`phx_join failed: ${ws.lastSent}`);
    }
    return { ws, handler, topic: `lv:${viewId}` };
  }

  // Warm up socket lifecycle before baseline so JIT/caches do not skew per-socket delta
  async function warmupSockets() {
    const warm = [];
    for (let i = 0; i < 25; i++) {
      warm.push(await createJoinedCounterSocket(`phx-warm-${i}`));
    }
    for (const s of warm) {
      await s.ws.receiveText(
        JSON.stringify(["1", "2", s.topic, "event", { type: "click", event: "inc", value: {} }]),
      );
      s.ws.close();
    }
  }
  await warmupSockets();

  const gcExposed = await forceGc();
  const baselineMem = process.memoryUsage();

  let idleMem;
  let activeMem;
  async function runSocketsLifecycle() {
    const sockets = [];
    for (let i = 0; i < BENCH_CONFIG.memorySockets; i++) {
      sockets.push(await createJoinedCounterSocket(`phx-mem-${i}`));
    }

    await forceGc();
    idleMem = process.memoryUsage();

    for (let step = 0; step < BENCH_CONFIG.memoryEventsPerSocket; step++) {
      const ref = String(step + 2);
      for (let i = 0; i < sockets.length; i++) {
        const s = sockets[i];
        await s.ws.receiveText(
          JSON.stringify(["1", ref, s.topic, "event", { type: "click", event: "inc", value: {} }]),
        );
      }
    }

    await forceGc();
    activeMem = process.memoryUsage();

    for (let i = 0; i < sockets.length; i++) {
      sockets[i].ws.close();
    }
    sockets.length = 0;
  }
  await runSocketsLifecycle();

  await new Promise((r) => setTimeout(r, 40));
  await forceGc();
  const afterCloseMem = process.memoryUsage();

  const mb = 1024 * 1024;
  const kb = 1024;
  const count = BENCH_CONFIG.memorySockets;

  const idleRssDelta = Math.max(0, idleMem.rss - baselineMem.rss);
  const idleHeapDelta = Math.max(0, idleMem.heapUsed - baselineMem.heapUsed);
  const activeRssDelta = Math.max(0, activeMem.rss - baselineMem.rss);
  const activeHeapDelta = Math.max(0, activeMem.heapUsed - baselineMem.heapUsed);

  return {
    elapsedMs: round(performance.now() - start, 1),
    memory: {
      socketCount: count,
      eventsPerSocket: BENCH_CONFIG.memoryEventsPerSocket,
      gcExposed,
      baseline: {
        rssBytes: baselineMem.rss,
        heapUsedBytes: baselineMem.heapUsed,
      },
      idleConnected: {
        rssDeltaBytes: idleRssDelta,
        heapUsedDeltaBytes: idleHeapDelta,
        rssKbPerSocket: round(idleRssDelta / count / kb, 2),
        heapUsedKbPerSocket: round(idleHeapDelta / count / kb, 2),
        rssMbPer1kSockets: round(idleRssDelta / mb, 2),
        heapUsedMbPer1kSockets: round(idleHeapDelta / mb, 2),
      },
      activeAfterEvents: {
        rssDeltaBytes: activeRssDelta,
        heapUsedDeltaBytes: activeHeapDelta,
        rssKbPerSocket: round(activeRssDelta / count / kb, 2),
        heapUsedKbPerSocket: round(activeHeapDelta / count / kb, 2),
        rssMbPer1kSockets: round(activeRssDelta / mb, 2),
        heapUsedMbPer1kSockets: round(activeHeapDelta / mb, 2),
      },
      afterClose: {
        rssDeltaBytes: afterCloseMem.rss - baselineMem.rss,
        heapUsedDeltaBytes: afterCloseMem.heapUsed - baselineMem.heapUsed,
      },
    },
  };
}

function measureClientBundle() {
  const candidates = [
    {
      name: "phoenix.min.js",
      path: resolve(ROOT_DIR, "node_modules/phoenix/priv/static/phoenix.min.js"),
    },
    {
      name: "phoenix_live_view.min.js",
      path: resolve(ROOT_DIR, "node_modules/phoenix_live_view/priv/static/phoenix_live_view.min.js"),
    },
  ];

  const files = [];
  let totalRawBytes = 0;
  let totalGzipBytes = 0;

  for (const item of candidates) {
    if (!existsSync(item.path)) continue;
    const raw = readFileSync(item.path);
    const gz = gzipSync(raw, { level: 9 });
    files.push({
      name: item.name,
      rawBytes: raw.byteLength,
      gzipBytes: gz.byteLength,
      rawKb: round(raw.byteLength / 1024, 2),
      gzipKb: round(gz.byteLength / 1024, 2),
    });
    totalRawBytes += raw.byteLength;
    totalGzipBytes += gz.byteLength;
  }

  return {
    measured: files.length === candidates.length,
    files,
    totalRawBytes,
    totalGzipBytes,
    totalRawKb: round(totalRawBytes / 1024, 2),
    totalGzipKb: round(totalGzipBytes / 1024, 2),
    referenceBaselines: [
      {
        label: "Typical React + ReactDOM + Next.js App Router runtime (reference, before app code)",
        gzipKbRange: "85-130",
        source: "reference",
        note: "Reference baseline only (not executed in this script). LiveViewJS ships a fixed-size client runtime regardless of the number of server-rendered LiveViews.",
      },
    ],
  };
}

function runWorker(command, args, label) {
  const result = spawnSync(command, args, {
    cwd: ROOT_DIR,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });

  if (result.error) {
    throw new Error(`${label} worker failed to spawn: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} worker exited with code ${result.status}:\n${result.stderr || result.stdout}`);
  }

  const startIdx = result.stdout.indexOf(JSON_START_MARKER);
  const endIdx = result.stdout.indexOf(JSON_END_MARKER);
  if (startIdx === -1 || endIdx === -1) {
    throw new Error(`${label} worker did not emit structured benchmark JSON:\n${result.stdout}`);
  }
  const jsonText = result.stdout.slice(startIdx + JSON_START_MARKER.length, endIdx).trim();
  return JSON.parse(jsonText);
}

function detectBunVersion() {
  const probe = spawnSync("bun", ["--version"], { encoding: "utf8" });
  if (probe.error || probe.status !== 0) return null;
  return probe.stdout.trim() || null;
}

function formatNumber(n) {
  return Number(n).toLocaleString("en-US");
}

function renderResultsMarkdown(report) {
  const { environment, runtimes, clientBundle } = report;
  const node = runtimes.node;
  const bun = runtimes.bun;

  const lines = [];
  lines.push("# LiveViewJS Benchmark Results");
  lines.push("");
  lines.push("> Reproducible local benchmarks executed directly against the built `packages/liveviewjs/dist/index.mjs` runtime using real compiled TSX templates and in-memory `WsHandler` Phoenix LiveView 1.2.18 wire framing.");
  lines.push("");
  lines.push("## Environment & Reproduction");
  lines.push("");
  lines.push(`- **Command**: \`${report.command}\``);
  lines.push(`- **Generated**: \`${report.generatedAt}\``);
  lines.push(`- **LiveViewJS**: \`v${report.liveviewjsVersion}\` (Phoenix LiveView wire protocol \`${report.protocolVersion}\`)`);
  lines.push(`- **Machine**: ${environment.cpuModel} (${environment.cpuCores} cores, ${environment.totalMemoryGb} GB RAM)`);
  lines.push(`- **OS**: \`${environment.os}\``);
  lines.push(`- **Node.js**: \`${environment.nodeVersion}\``);
  lines.push(`- **Bun**: ${environment.bunVersion ? `\`v${environment.bunVersion}\`` : "_not installed on this machine_"}`);
  lines.push("");

  // 1. SSR Throughput
  lines.push("## 1. SSR Throughput");
  lines.push("");
  lines.push(`Warmed up before timing; averaged across ${report.config.ssrRuns} runs on a deterministic fixed dataset.`);
  lines.push("");
  if (bun) {
    lines.push("| Workload | Output Size | Node renders/sec | Node mean (ms) | Bun renders/sec | Bun mean (ms) |");
    lines.push("| --- | ---: | ---: | ---: | ---: | ---: |");
    lines.push(
      `| Counter TSX template | ${formatNumber(node.ssr.counterTsx.htmlBytes)} B | ${formatNumber(node.ssr.counterTsx.rendersPerSec)} | ${node.ssr.counterTsx.meanMs} | ${formatNumber(bun.ssr.counterTsx.rendersPerSec)} | ${bun.ssr.counterTsx.meanMs} |`,
    );
    lines.push(
      `| 200-row keyed data-table TSX | ${formatNumber(node.ssr.dataTable200Tsx.htmlBytes)} B | ${formatNumber(node.ssr.dataTable200Tsx.rendersPerSec)} | ${node.ssr.dataTable200Tsx.meanMs} | ${formatNumber(bun.ssr.dataTable200Tsx.rendersPerSec)} | ${bun.ssr.dataTable200Tsx.meanMs} |`,
    );
    lines.push(
      `| Counter full HTTP SSR (mount + HMAC session + HTML doc) | ${formatNumber(node.ssr.counterFullHttpSsr.htmlBytes)} B | ${formatNumber(node.ssr.counterFullHttpSsr.rendersPerSec)} | ${node.ssr.counterFullHttpSsr.meanMs} | ${formatNumber(bun.ssr.counterFullHttpSsr.rendersPerSec)} | ${bun.ssr.counterFullHttpSsr.meanMs} |`,
    );
  } else {
    lines.push("| Workload | Output Size | Node renders/sec | Node mean (ms) |");
    lines.push("| --- | ---: | ---: | ---: |");
    lines.push(
      `| Counter TSX template | ${formatNumber(node.ssr.counterTsx.htmlBytes)} B | ${formatNumber(node.ssr.counterTsx.rendersPerSec)} | ${node.ssr.counterTsx.meanMs} |`,
    );
    lines.push(
      `| 200-row keyed data-table TSX | ${formatNumber(node.ssr.dataTable200Tsx.htmlBytes)} B | ${formatNumber(node.ssr.dataTable200Tsx.rendersPerSec)} | ${node.ssr.dataTable200Tsx.meanMs} |`,
    );
    lines.push(
      `| Counter full HTTP SSR (mount + HMAC session + HTML doc) | ${formatNumber(node.ssr.counterFullHttpSsr.htmlBytes)} B | ${formatNumber(node.ssr.counterFullHttpSsr.rendersPerSec)} | ${node.ssr.counterFullHttpSsr.meanMs} |`,
    );
  }
  lines.push("");

  // 2. Event -> Diff Latency
  lines.push("## 2. Event → Diff Latency (In-Memory `WsHandler`)");
  lines.push("");
  lines.push("End-to-end `Phx.parse` → `handleEvent` → `render` → `deepDiff` → `JSON.stringify` → `ws.send` latency.");
  lines.push("");
  const eventRows = [
    ["Counter step (`inc`)", "counterStep"],
    ["200-row table — single-row update", "singleRowUpdate200"],
    ["200-row table — full sort + filter", "sortAndFilter200"],
  ];
  if (bun) {
    lines.push("| Event Workload | Node p50 (µs) | Node p95 (µs) | Node p99 (µs) | Bun p50 (µs) | Bun p95 (µs) | Bun p99 (µs) |");
    lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
    for (const [label, key] of eventRows) {
      const n = node.eventToDiff[key];
      const b = bun.eventToDiff[key];
      lines.push(`| ${label} | ${n.p50Us} | ${n.p95Us} | ${n.p99Us} | ${b.p50Us} | ${b.p95Us} | ${b.p99Us} |`);
    }
  } else {
    lines.push("| Event Workload | p50 (µs) | p95 (µs) | p99 (µs) | p50 (ms) | p99 (ms) |");
    lines.push("| --- | ---: | ---: | ---: | ---: | ---: |");
    for (const [label, key] of eventRows) {
      const n = node.eventToDiff[key];
      lines.push(`| ${label} | ${n.p50Us} | ${n.p95Us} | ${n.p99Us} | ${n.p50Ms} | ${n.p99Ms} |`);
    }
  }
  lines.push("");

  // 3. Wire Payload Size
  lines.push("## 3. Wire Payload Size (UTF-8 Bytes)");
  lines.push("");
  lines.push("Exact serialized UTF-8 byte counts of the full LiveViewJS WebSocket `phx_reply` diff frame vs. equivalent full JSON and full rendered HTML payloads.");
  lines.push("");
  const wp = node.wirePayload;
  lines.push("| Update Scenario | LiveViewJS WS Diff Frame | Equivalent Full JSON | Full Rendered HTML | Reduction vs. HTML |");
  lines.push("| --- | ---: | ---: | ---: | ---: |");
  lines.push(
    `| Counter step | **${formatNumber(wp.counterStep.diffFrameBytes)} B** | ${formatNumber(wp.counterStep.jsonStateBytes)} B | ${formatNumber(wp.counterStep.fullHtmlBytes)} B | ${wp.counterStep.vsHtmlReductionPct}% |`,
  );
  lines.push(
    `| 200-row table — single-row update | **${formatNumber(wp.singleRowUpdate200.diffFrameBytes)} B** | ${formatNumber(wp.singleRowUpdate200.jsonRowsBytes)} B | ${formatNumber(wp.singleRowUpdate200.fullHtmlBytes)} B | **${wp.singleRowUpdate200.vsHtmlReductionPct}%** (${wp.singleRowUpdate200.vsJsonReductionPct}% vs. JSON) |`,
  );
  lines.push(
    `| 200-row table — full sort + filter | **${formatNumber(wp.sortAndFilter200.diffFrameBytes)} B** | ${formatNumber(wp.sortAndFilter200.jsonRowsBytes)} B | ${formatNumber(wp.sortAndFilter200.fullHtmlBytes)} B | ${wp.sortAndFilter200.vsHtmlReductionPct}% |`,
  );
  lines.push("");
  lines.push("Actual 200-row single-row LiveViewJS WS diff frame sent on the wire:");
  lines.push("");
  lines.push("```json");
  lines.push(wp.singleRowUpdate200.sampleFrame);
  lines.push("```");
  lines.push("");
  if (clientBundle.measured) {
    lines.push("### Fixed Client JS Bundle (Measured vs. Reference)");
    lines.push("");
    lines.push(
      `- **LiveViewJS client runtime** (${clientBundle.files.map((f) => `\`${f.name}\``).join(" + ")}): **${clientBundle.totalGzipKb} KB gzipped** (${clientBundle.totalRawKb} KB minified raw) — fixed regardless of how many LiveViews or routes your app contains.`,
    );
    for (const ref of clientBundle.referenceBaselines) {
      lines.push(`- **${ref.label}**: ~${ref.gzipKbRange} KB gzipped _(${ref.note})_`);
    }
    lines.push("");
  }

  // 4. Memory Footprint
  lines.push(`## 4. Memory Footprint (${formatNumber(node.memory.socketCount)} Connected LiveView Sockets)`);
  lines.push("");
  lines.push(
    `Measured via \`process.memoryUsage()\` after warmup and explicit GC (\`--expose-gc\` in Node, \`Bun.gc(true)\` in Bun). All ${formatNumber(node.memory.socketCount)} sockets are cleanly closed after measurement.`,
  );
  lines.push("");
  if (bun) {
    lines.push("| Phase | Node RSS Δ | Node Heap Δ | Node Heap/Socket | Bun RSS Δ | Bun Heap Δ | Bun Heap/Socket |");
    lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
    lines.push(
      `| 1,000 idle connected sockets | ${node.memory.idleConnected.rssMbPer1kSockets} MB | ${node.memory.idleConnected.heapUsedMbPer1kSockets} MB | ${node.memory.idleConnected.heapUsedKbPerSocket} KB | ${bun.memory.idleConnected.rssMbPer1kSockets} MB | ${bun.memory.idleConnected.heapUsedMbPer1kSockets} MB | ${bun.memory.idleConnected.heapUsedKbPerSocket} KB |`,
    );
    lines.push(
      `| After ${formatNumber(node.memory.socketCount * node.memory.eventsPerSocket)} events (${node.memory.eventsPerSocket}/socket) | ${node.memory.activeAfterEvents.rssMbPer1kSockets} MB | ${node.memory.activeAfterEvents.heapUsedMbPer1kSockets} MB | ${node.memory.activeAfterEvents.heapUsedKbPerSocket} KB | ${bun.memory.activeAfterEvents.rssMbPer1kSockets} MB | ${bun.memory.activeAfterEvents.heapUsedMbPer1kSockets} MB | ${bun.memory.activeAfterEvents.heapUsedKbPerSocket} KB |`,
    );
  } else {
    lines.push("| Phase | RSS Δ (1k sockets) | HeapUsed Δ (1k sockets) | RSS / Socket | HeapUsed / Socket |");
    lines.push("| --- | ---: | ---: | ---: | ---: |");
    lines.push(
      `| 1,000 idle connected sockets | ${node.memory.idleConnected.rssMbPer1kSockets} MB | ${node.memory.idleConnected.heapUsedMbPer1kSockets} MB | ${node.memory.idleConnected.rssKbPerSocket} KB | ${node.memory.idleConnected.heapUsedKbPerSocket} KB |`,
    );
    lines.push(
      `| After ${formatNumber(node.memory.socketCount * node.memory.eventsPerSocket)} events (${node.memory.eventsPerSocket}/socket) | ${node.memory.activeAfterEvents.rssMbPer1kSockets} MB | ${node.memory.activeAfterEvents.heapUsedMbPer1kSockets} MB | ${node.memory.activeAfterEvents.rssKbPerSocket} KB | ${node.memory.activeAfterEvents.heapUsedKbPerSocket} KB |`,
    );
  }
  lines.push("");

  return `${lines.join("\n")}\n`;
}

async function main() {
  if (process.argv.includes("--worker")) {
    const result = await runRuntimeBenchmarks();
    process.stdout.write(`${JSON_START_MARKER}\n${JSON.stringify(result)}\n${JSON_END_MARKER}\n`);
    return;
  }
  if (process.argv.includes("--worker-memory")) {
    const result = await runMemoryBenchmark();
    process.stdout.write(`${JSON_START_MARKER}\n${JSON.stringify(result)}\n${JSON_END_MARKER}\n`);
    return;
  }

  if (!existsSync(DIST_INDEX)) {
    console.error(
      "Missing packages/liveviewjs/dist/index.mjs. Run `npm run dist -w packages/liveviewjs` before running benchmarks.",
    );
    process.exit(1);
  }

  const pkg = JSON.parse(readFileSync(PKG_JSON, "utf8"));
  const { DEFAULT_LIVEVIEW_VERSION } = await import(DIST_INDEX);
  const cpus = os.cpus();
  const skipBun = process.argv.includes("--no-bun");
  const bunVersion = skipBun ? null : detectBunVersion();

  console.log(`Running LiveViewJS v${pkg.version} benchmarks on Node ${process.version}...`);
  const nodePerf = runWorker(process.execPath, [__filename, "--worker"], "Node");
  const nodeMem = runWorker(process.execPath, ["--expose-gc", __filename, "--worker-memory"], "Node (memory)");
  const nodeResult = {
    ...nodePerf,
    gcExposed: nodeMem.memory.gcExposed,
    elapsedMs: round(nodePerf.elapsedMs + nodeMem.elapsedMs, 1),
    memory: nodeMem.memory,
  };

  let bunResult = null;
  if (bunVersion) {
    console.log(`Detected Bun v${bunVersion}; running matching Bun benchmark pass...`);
    const bunPerf = runWorker("bun", [__filename, "--worker"], "Bun");
    const bunMem = runWorker("bun", [__filename, "--worker-memory"], "Bun (memory)");
    bunResult = {
      ...bunPerf,
      gcExposed: bunMem.memory.gcExposed,
      elapsedMs: round(bunPerf.elapsedMs + bunMem.elapsedMs, 1),
      memory: bunMem.memory,
    };
  } else {
    console.log("Bun not detected; reporting Node.js benchmark results only.");
  }

  const clientBundle = measureClientBundle();

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    command: "npm run bench",
    liveviewjsVersion: pkg.version,
    protocolVersion: DEFAULT_LIVEVIEW_VERSION,
    environment: {
      os: `${os.platform()} ${os.release()} (${os.arch()})`,
      platform: os.platform(),
      release: os.release(),
      arch: os.arch(),
      cpuModel: cpus[0]?.model?.trim() ?? "unknown",
      cpuCores: cpus.length,
      totalMemoryGb: round(os.totalmem() / (1024 ** 3), 1),
      nodeVersion: process.version,
      bunVersion,
    },
    config: BENCH_CONFIG,
    runtimes: {
      node: nodeResult,
      bun: bunResult,
    },
    clientBundle,
  };

  writeFileSync(RESULTS_JSON_PATH, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  writeFileSync(RESULTS_MD_PATH, renderResultsMarkdown(report), "utf8");

  console.log("");
  console.log("Headline Benchmark Summary:");
  console.log(
    `  SSR (Node): Counter ${formatNumber(nodeResult.ssr.counterTsx.rendersPerSec)} renders/s (${nodeResult.ssr.counterTsx.meanMs} ms) | 200-row table ${formatNumber(nodeResult.ssr.dataTable200Tsx.rendersPerSec)} renders/s (${nodeResult.ssr.dataTable200Tsx.meanMs} ms)`,
  );
  if (bunResult) {
    console.log(
      `  SSR (Bun):  Counter ${formatNumber(bunResult.ssr.counterTsx.rendersPerSec)} renders/s (${bunResult.ssr.counterTsx.meanMs} ms) | 200-row table ${formatNumber(bunResult.ssr.dataTable200Tsx.rendersPerSec)} renders/s (${bunResult.ssr.dataTable200Tsx.meanMs} ms)`,
    );
  }
  console.log(
    `  Event->Diff p50/p95/p99 (Node): counter ${nodeResult.eventToDiff.counterStep.p50Us}/${nodeResult.eventToDiff.counterStep.p95Us}/${nodeResult.eventToDiff.counterStep.p99Us} us | 1-row ${nodeResult.eventToDiff.singleRowUpdate200.p50Us}/${nodeResult.eventToDiff.singleRowUpdate200.p95Us}/${nodeResult.eventToDiff.singleRowUpdate200.p99Us} us | 200-row sort+filter ${nodeResult.eventToDiff.sortAndFilter200.p50Us}/${nodeResult.eventToDiff.sortAndFilter200.p95Us}/${nodeResult.eventToDiff.sortAndFilter200.p99Us} us`,
  );
  console.log(
    `  Wire Bytes (1-row/200): ${nodeResult.wirePayload.singleRowUpdate200.diffFrameBytes} B diff vs ${formatNumber(nodeResult.wirePayload.singleRowUpdate200.jsonRowsBytes)} B JSON (${nodeResult.wirePayload.singleRowUpdate200.vsJsonReductionPct}% smaller) vs ${formatNumber(nodeResult.wirePayload.singleRowUpdate200.fullHtmlBytes)} B HTML (${nodeResult.wirePayload.singleRowUpdate200.vsHtmlReductionPct}% smaller)`,
  );
  console.log(
    `  Memory (1k sockets, Node): idle ${nodeResult.memory.idleConnected.heapUsedMbPer1kSockets} MB heap (${nodeResult.memory.idleConnected.heapUsedKbPerSocket} KB/socket), ${nodeResult.memory.idleConnected.rssMbPer1kSockets} MB RSS`,
  );
  console.log(`  Wrote benchmarks/results.json and benchmarks/RESULTS.md.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
