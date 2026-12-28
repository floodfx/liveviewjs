# LiveViewJS Benchmark Results

> Reproducible local benchmarks executed directly against the built `packages/liveviewjs/dist/index.mjs` runtime using real compiled TSX templates and in-memory `WsHandler` Phoenix LiveView 1.2.18 wire framing.

## Environment & Reproduction

- **Command**: `npm run bench`
- **Generated**: `2026-12-28T02:11:06.468Z`
- **LiveViewJS**: `v1.1.0` (Phoenix LiveView wire protocol `1.2.18`)
- **Machine**: Apple M1 Pro (10 cores, 32 GB RAM)
- **OS**: `darwin 23.6.0 (arm64)`
- **Node.js**: `v24.12.0`
- **Bun**: `v1.3.11`

## 1. SSR Throughput

Warmed up before timing; averaged across 5 runs on a deterministic fixed dataset.

| Workload | Output Size | Node renders/sec | Node mean (ms) | Bun renders/sec | Bun mean (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Counter TSX template | 291 B | 6,769,410 | 0.0001 | 5,739,924 | 0.0002 |
| 200-row keyed data-table TSX | 28,048 B | 5,184 | 0.1929 | 4,337 | 0.2306 |
| Counter full HTTP SSR (mount + HMAC session + HTML doc) | 893 B | 14,842 | 0.0674 | 26,395 | 0.0379 |

## 2. Event → Diff Latency (In-Memory `WsHandler`)

End-to-end `Phx.parse` → `handleEvent` → `render` → `deepDiff` → `JSON.stringify` → `ws.send` latency.

| Event Workload | Node p50 (µs) | Node p95 (µs) | Node p99 (µs) | Bun p50 (µs) | Bun p95 (µs) | Bun p99 (µs) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Counter step (`inc`) | 8.3 | 11.5 | 16.9 | 7.8 | 13 | 20.5 |
| 200-row table — single-row update | 1934 | 2159.3 | 2292.9 | 2372.8 | 2634.2 | 3096.3 |
| 200-row table — full sort + filter | 2356.4 | 2575.7 | 2726 | 3260.8 | 3891.1 | 4396.6 |

## 3. Wire Payload Size (UTF-8 Bytes)

Exact serialized UTF-8 byte counts of the full LiveViewJS WebSocket `phx_reply` diff frame vs. equivalent full JSON and full rendered HTML payloads.

| Update Scenario | LiveViewJS WS Diff Frame | Equivalent Full JSON | Full Rendered HTML | Reduction vs. HTML |
| --- | ---: | ---: | ---: | ---: |
| Counter step | **93 B** | 14 B | 291 B | 68.04% |
| 200-row table — single-row update | **130 B** | 20,567 B | 28,048 B | **99.54%** (99.37% vs. JSON) |
| 200-row table — full sort + filter | **23,668 B** | 20,567 B | 28,048 B | 15.62% |

Actual 200-row single-row LiveViewJS WS diff frame sent on the wire:

```json
["1","1601","lv:phx-bench-view","phx_reply",{"status":"ok","response":{"diff":{"3":{"k":{"42":{"5":"5666","6":"35"},"kc":200}}}}}]
```

### Fixed Client JS Bundle (Measured vs. Reference)

- **LiveViewJS client runtime** (`phoenix.min.js` + `phoenix_live_view.min.js`): **46 KB gzipped** (148.22 KB minified raw) — fixed regardless of how many LiveViews or routes your app contains.
- **Typical React + ReactDOM + Next.js App Router runtime (reference, before app code)**: ~85-130 KB gzipped _(Reference baseline only (not executed in this script). LiveViewJS ships a fixed-size client runtime regardless of the number of server-rendered LiveViews.)_

## 4. Memory Footprint (1,000 Connected LiveView Sockets)

Measured via `process.memoryUsage()` after warmup and explicit GC (`--expose-gc` in Node, `Bun.gc(true)` in Bun). All 1,000 sockets are cleanly closed after measurement.

| Phase | Node RSS Δ | Node Heap Δ | Node Heap/Socket | Bun RSS Δ | Bun Heap Δ | Bun Heap/Socket |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 idle connected sockets | 24.05 MB | 5.51 MB | 5.64 KB | 27.33 MB | 4.78 MB | 4.89 KB |
| After 5,000 events (5/socket) | 37.28 MB | 5.18 MB | 5.31 KB | 49.39 MB | 4.51 MB | 4.62 KB |

