---
sidebar_position: 5
---

# Vite, esbuild & Hot Module Reloading

LiveViewJS ships first-class build and development plugins in `"liveviewjs/vite"` so `.tsx` / `.jsx` templates compile to flat static-hoisted `html` templates with crisp syntax diagnostics and fast HMR updates.

## Vite Plugin (`liveViewVitePlugin` / `liveViewPlugin`)

```ts
import { defineConfig } from "vite";
import { liveViewVitePlugin } from "liveviewjs/vite";

export default defineConfig({
  plugins: [
    liveViewVitePlugin({
      hmrReload: true,
      async onLiveViewHotUpdate(file) {
        console.log("Reloaded LiveView module:", file);
      },
    }),
  ],
});
```

When a `.tsx` or `.jsx` file changes during `vite dev`:
1. `onLiveViewHotUpdate(file)` runs (if configured).
2. The plugin sends a custom HMR event (`liveviewjs:update`) with `{ file }` over Vite's dev WebSocket.
3. Unless `hmrReload: false` is set, the browser automatically reloads to reflect server template changes.

Malformed TSX produces structured parser diagnostics:
`[liveviewjs/vite] Syntax error in app/routes/index.tsx:<line>:<col>: ...`

## Zero-Restart Server Reloads (`createHotReloadLiveViewProxy`)

Combine `createHotReloadLiveViewProxy` with `viteServer.ssrLoadModule` so edits to LiveView modules take effect on the next mount, event, or render without restarting your dev server:

```ts
import { createHotReloadLiveViewProxy } from "liveviewjs/vite";

const counterRoute = createHotReloadLiveViewProxy(async () => {
  const mod = await viteServer.ssrLoadModule("/app/routes/index.tsx");
  return mod.default;
});
```

## esbuild Plugin (`liveViewEsbuildPlugin`)

For lightweight production bundling without Vite, use `liveViewEsbuildPlugin()` from `"liveviewjs/vite"`:

```js
import { build } from "esbuild";
import { liveViewEsbuildPlugin } from "liveviewjs/vite";

await build({
  entryPoints: ["app/server.ts"],
  outfile: "dist/server.mjs",
  bundle: true,
  format: "esm",
  platform: "node",
  plugins: [liveViewEsbuildPlugin()],
});
```
