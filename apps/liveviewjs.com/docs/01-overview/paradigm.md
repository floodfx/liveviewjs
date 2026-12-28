---
sidebar_position: 2
---

import {
  LiveViewLoopDiagram,
  SpaVsLiveViewDiagram,
} from "@site/src/components/DocsVisuals";

# LiveView Paradigm

Build rich, real-time apps from **one codebase**. State and business logic stay on the server (or inside a browser Web Worker via `liveviewjs/wasm`), and only tiny DOM diffs travel over the wire.

<LiveViewLoopDiagram />

## What LiveViewJS Handles for You

:::info Batteries Included
LiveViewJS manages the hard real-time plumbing automatically:

- Persistent WebSocket connections, heartbeats, and reconnects
- Minimal DOM diffing and in-place patching
- Routing events, forms, and Zod validation
- Multiplayer PubSub and chunked file uploads
:::

## How It Differs from SPAs

<SpaVsLiveViewDiagram />

| | Traditional SPA | LiveViewJS |
| --- | --- | --- |
| **Codebases** | 2 (frontend + backend API) | **1 unified codebase** |
| **Data fetching** | REST / GraphQL / React Query | **Direct DB access in handlers** |
| **Validation** | Client + server schemas duplicated | **One Zod schema** |
| **Client JS size** | Grows with every route & library | **46 KB gzip fixed** |
| **First paint** | Wait for JS bundle + API calls | **Instant HTML** |
| **Real-time updates** | Extra socket / polling setup | **Built in by default** |

## Where to Go Next

- Jump into [Project Setup](../02-quick-starts/project-setup.md) to scaffold an app in under a minute.
- Inspect the [5-method LiveView API](../03-anatomy-of-a-liveview/liveview-api.md).
- Explore the interactive [Lifecycle diagrams](../05-lifecycle-of-a-liveview/intro.md).
