# LiveViewJS Benchmark Results

> Reproducible local benchmarks executed directly against the built `packages/liveviewjs/dist/index.mjs` runtime using real compiled TSX templates and in-memory `WsHandler` Phoenix LiveView 1.2.18 wire framing.

## Environment & Reproduction

- **Command**: `npm run bench`
- **Generated**: `2026-12-28T02:17:52.824Z`
- **LiveViewJS**: `v1.1.0` (Phoenix LiveView wire protocol `1.2.18`)
- **Machine**: Apple M1 Pro (10 cores, 32 GB RAM)
- **OS**: `darwin 23.6.0 (arm64)`
- **Node.js**: `v24.12.0`
- **Bun**: `v1.3.11`

## 1. SSR Throughput

Warmed up before timing; averaged across 5 runs on a deterministic fixed dataset.

| Workload | Output Size | Node renders/sec | Node mean (ms) | Bun renders/sec | Bun mean (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Counter TSX template | 291 B | 6,914,593 | 0.0001 | 5,780,404 | 0.0002 |
| 200-row keyed data-table TSX | 28,048 B | 5,113 | 0.1956 | 4,365 | 0.2291 |
| Counter full HTTP SSR (mount + HMAC session + HTML doc) | 893 B | 14,867 | 0.0673 | 26,056 | 0.0384 |

## 2. Event → Diff Latency (In-Memory `WsHandler`)

End-to-end `Phx.parse` → `handleEvent` → `render` → `deepDiff` → `JSON.stringify` → `ws.send` latency.

| Event Workload | Node p50 (µs) | Node p95 (µs) | Node p99 (µs) | Bun p50 (µs) | Bun p95 (µs) | Bun p99 (µs) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Counter step (`inc`) | 7.3 | 10.8 | 15.6 | 6.1 | 10.9 | 16.5 |
| 200-row table — single-row update | 1474.8 | 1703.7 | 1818.9 | 1882.6 | 2093 | 2597.6 |
| 200-row table — full sort + filter | 1478.1 | 1709.3 | 1841 | 1942.4 | 2125.1 | 2823 |

## 3. Wire Payload Size (UTF-8 Bytes)

Exact serialized UTF-8 byte counts of the full LiveViewJS WebSocket `phx_reply` diff frame vs. equivalent full JSON and full rendered HTML payloads.

| Update Scenario | LiveViewJS WS Diff Frame | Equivalent Full JSON | Full Rendered HTML | Reduction vs. HTML |
| --- | ---: | ---: | ---: | ---: |
| Counter step | **93 B** | 14 B | 291 B | 68.04% |
| 200-row table — single-row update | **130 B** | 20,567 B | 28,048 B | **99.54%** (99.37% vs. JSON) |
| 200-row table — full sort + filter | **1,925 B** | 20,567 B | 28,048 B | 93.14% |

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
| 1,000 idle connected sockets | 20.83 MB | 5.52 MB | 5.65 KB | 27.44 MB | 4.78 MB | 4.9 KB |
| After 5,000 events (5/socket) | 34.72 MB | 5.2 MB | 5.32 KB | 50.81 MB | 4.54 MB | 4.64 KB |

