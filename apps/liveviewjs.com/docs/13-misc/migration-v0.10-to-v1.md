---
sidebar_position: 10
---

# Migrating from v0.10 to Single-Package LiveViewJS

Earlier `0.10.x` releases split LiveViewJS across `@liveviewjs/core`, `@liveviewjs/express`, `@liveviewjs/deno`, and `@liveviewjs/gen`. LiveViewJS now ships as a **single unified `liveviewjs` package** with runtime subpaths and first-class TSX support.

## Package Import Migration

| Legacy (`0.10.x`) | Modern (`liveviewjs`) |
| --- | --- |
| `@liveviewjs/core` | `"liveviewjs"` |
| `@liveviewjs/express` | `"liveviewjs/node"` (`serveNode`, `NodeExpressLiveViewServer`, `RedisPubSub`) |
| `@liveviewjs/deno` | Replaced by `"liveviewjs/web"`, `"liveviewjs/bun"`, and `"liveviewjs/workerd"` |
| `@liveviewjs/gen` | `npx create-liveviewjs --runtime <node\|bun\|workerd>` |

## Updating Your Server Setup

Replace `NodeExpressLiveViewServer` boilerplate (unless you specifically need Express middleware) with the runtime-neutral `createLiveViewHandler` + `serveNode`:

```ts
import { createLiveViewHandler } from "liveviewjs/web";
import { serveNode } from "liveviewjs/node";

const handler = createLiveViewHandler({
  router,
  htmlPageTemplate,
  signingSecret: process.env.SESSION_SECRET ?? "change-me",
});

serveNode(handler, { port: 3000 });
```

If you stay on Express, update your import from `"@liveviewjs/express"` to `"liveviewjs/node"` and call `liveServer.verifyUpgrade(req)` during WebSocket upgrades to enable origin verification.

## Migrating Templates from `html\`...\`` to TSX

Existing `html\`...\`` tagged templates continue to work unchanged. To adopt typed TSX templates incrementally:

1. Add `"jsx": "react-jsx"` and `"jsxImportSource": "liveviewjs"` to `tsconfig.json`.
2. Add `liveViewVitePlugin()` or `liveViewEsbuildPlugin()` from `"liveviewjs/vite"` to your build step.
3. Rename `.ts` view files to `.tsx` and return JSX elements directly from `render(ctx, meta)`.

## Adopting New Primitives

- **Routing & layouts**: Replace flat route objects with `createModuleMapRouter` or `createRoutesRouter([defineRoute(...)])` and cascading `_layout.tsx` files.
- **Forms**: Use `createFormFactory` with `<Form>`, `<Input>`, `<ErrorTag>`, and `phx-auto-recover`.
- **Streams & async**: Use `socket.stream(...)` for large lists and `socket.assignAsync(...)` + `<AsyncResult>` for non-blocking loads.
- **Uploads**: Use `<LiveFileInput />`, `<LiveImgPreview />`, and `MemoryFileSystemAdaptor` (for Bun/Workers) or `NodeFileSystemAdaptor` (for Node.js).
