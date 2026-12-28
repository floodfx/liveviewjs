# LiveViewJS Benchmarks

Reproducible, zero-mock local benchmarks executed directly against the built `packages/liveviewjs/dist/index.mjs` runtime using real static-hoisted TSX templates (compiled via `liveviewjs/vite`) and in-memory `WsHandler` Phoenix LiveView `1.2.18` wire framing.

## Running

```bash
# Ensure packages/liveviewjs/dist is up to date
npm run dist -w packages/liveviewjs

# Run all 4 benchmarks (automatically detects and benchmarks Bun if installed)
npm run bench
```

Optional flags:

```bash
# Run Node.js only (skip Bun even when installed)
node benchmarks/run.mjs --no-bun
```

Running `npm run bench` updates both:

- [`benchmarks/results.json`](./results.json) — machine-readable report imported by docs/site pages.
- [`benchmarks/RESULTS.md`](./RESULTS.md) — human-readable tables with machine, OS, Node.js, and Bun metadata.

## What Is Measured

All workloads warm up before timing, run multiple passes, and use a fixed deterministic dataset (no `Math.random()`).

1. **SSR Throughput** — renders/sec and mean latency for:
   - Small Counter TSX template (`renderCounter(ctx).toString()`)
   - 200-row keyed data-table TSX template (`renderDataTable(ctx).toString()`)
   - Full HTTP SSR (`handleHttpLiveView`: `mount` → `handleParams` → `render` → HMAC session signing → HTML document)
2. **Event → Diff Latency** — p50 / p95 / p99 latencies in microseconds & milliseconds via an in-memory `WsHandler` (`Phx.parse` → `handleEvent` → `render` → `deepDiff` → `JSON.stringify` → `ws.send`):
   - Counter step (`inc`)
   - Single-row update inside a 200-row keyed table
   - Full 200-row filter + sort diff computation
3. **Wire Payload Size (UTF-8 Bytes)** — exact byte counts of the emitted Phoenix LiveView WebSocket `phx_reply` diff frame vs. equivalent full JSON rows payload vs. full rendered HTML payload, plus measured minified + gzipped sizes of the fixed client JS runtime (`phoenix.min.js` + `phoenix_live_view.min.js`) alongside clearly labelled industry reference ranges for typical React/Next.js baselines.
4. **Memory Footprint** — isolated subprocess measurement (`--expose-gc` in Node, `Bun.gc(true)` in Bun) of RSS and `heapUsed` deltas for 1,000 idle connected LiveView sockets, after 5,000 live events (5 per socket), and after cleanly closing all 1,000 sockets.

## Methodology Notes

- **In-memory transport**: Event → Diff latency measures server CPU + wire serialization inside `WsHandler` without TCP/TLS/proxy network latency.
- **Reference baselines**: React/Next.js client bundle numbers in `RESULTS.md` and `results.json` are explicitly marked as illustrative industry references (`"source": "reference"`), not executed by this script.
