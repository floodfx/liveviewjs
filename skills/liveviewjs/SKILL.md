---
name: liveviewjs
description: >
  Build, debug, and deploy real-time, multiplayer LiveView applications in TypeScript & TSX with LiveViewJS
  across Node.js, Bun, Cloudflare Workers, and Browser Web Worker / WASM (`liveviewjs/wasm`). Use whenever creating or editing LiveViews,
  LiveComponents, TSX templates (`jsxImportSource: "liveviewjs"`), typed routes and cascading
  `_layout.tsx`, Zod forms (`createFormFactory`/`<Form>`/`<Input>`/`<ErrorTag>`), streams
  (`socket.stream`), async assigns (`socket.assignAsync`/`<AsyncResult>`), client `JS` commands,
  `defineHooks`, chunked/external uploads (`<LiveFileInput>`), PubSub, copy-in core UI components
  (`npx liveviewjs add`), or `serveNode`/`serveBun`/
  `createWorkerdHandler`/`createWorkerdDurableObjectClass`/`createWasmWorkerHost`/`createWasmSocketTransport` runtime handlers.
---

# LiveViewJS Skill

## Mental Model

LiveViewJS renders **TSX templates exclusively on the server** and patches the browser DOM incrementally over a persistent WebSocket connection:

1. **HTTP SSR (`GET`)**: runs `mount` -> `handleParams` -> `render`, returning complete HTML immediately.
2. **WebSocket mount**: browser connects `LiveSocket`, server runs `mount` (`socket.connected === true`) -> `handleParams` -> `render`.
3. **Interactive loop**: DOM attributes (`phx-click`, `phx-change`, `phx-submit`, `phx-value-*`, `phx-target`) dispatch events to `handleEvent(event, socket)`. Server updates state with `socket.assign`, `socket.stream`, or `socket.assignAsync`, and sends minimal dynamic diffs to the browser.

Always configure `tsconfig.json` with:
```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "liveviewjs"
  }
}
```
And enable `liveViewVitePlugin()` (Vite) or `liveViewEsbuildPlugin()` (esbuild) from `"liveviewjs/vite"` for build-time static hoisting.

## Subpath Export Map

- `"liveviewjs"` — `createLiveView`, `createLiveComponent`, `createModuleMapRouter`, `defineRoute`, `createRoutesRouter`, `mergeRouters`, `createFormFactory`, `toForm`, `bindInputs`, `AsyncResult`, `JS`, `defineHooks`, `Link`, `Form`, `Input`, `ErrorTag`, `CsrfInput`, `LiveFileInput`, `LiveImgPreview`, `uploadErrors`, `uploadErrorToString`, `SingleProcessPubSub`, `BroadcastChannelPubSub`, `createDistributedPubSub`, `html`, `safe`
- `"liveviewjs/web"` — `createLiveViewHandler`, `WebLiveViewHandler`, `isOriginAllowed`, `WebHmacSerDe`, `MemorySessionStore`, `MemoryFileSystemAdaptor`, `staticChanged`, `getConnectParams`
- `"liveviewjs/node"` — `serveNode`, `NodeExpressLiveViewServer`, `createFileSystemRouter`, `createFileSystemRouterAsync`, `NodeJwtSerDe`, `NodeFileSystemAdaptor`, `RedisPubSub`
- `"liveviewjs/bun"` — `serveBun`, `BunWebSocketAdaptor`
- `"liveviewjs/workerd"` — `createWorkerdHandler`, `WorkerdWebSocketAdaptor`, `createWorkerdDurableObjectClass`, `routeWorkerdToDurableObject`
- `"liveviewjs/wasm"` — `createWasmWorkerHost`, `createWasmSocketTransport`, `WasmMessagePortAdaptor`, `BroadcastChannelPubSub`, `renderStaticRoutes`
- `"liveviewjs/vite"` — `liveViewVitePlugin`, `liveViewPlugin`, `liveViewEsbuildPlugin`, `compileTsxToLiveView`, `createHotReloadLiveViewProxy`

## Anti-Hallucination Guardrails

- **NEVER use React hooks or client closures**: Do NOT write `useState`, `useEffect`, `useRef`, `useMemo`, `useCallback`, `onClick={...}`, `onChange={...}`, or `onSubmit={...}`. State lives on the server (`socket.assign`, `socket.stream`, `socket.assignAsync`) and events bind via `phx-click`, `phx-change`, `phx-submit`, or `JS.*`.
- **NEVER import retired v0.10 packages**: Do NOT import `@liveviewjs/core`, `@liveviewjs/express`, `@liveviewjs/deno`, `@liveviewjs/gen`, or `@liveviewjs/lambda-examples`. Use `"liveviewjs"` and its subpath exports exclusively.
- **ALWAYS pass `csrfToken={meta.csrfToken}` on `<Form>`** and set an `id` on forms using `phx-auto-recover`.
- **ALWAYS put `id="..."` and `phx-update="stream"`** on stream containers, and give each rendered stream child `id={domId}`.
- **ALWAYS give `phx-hook` elements a unique `id`** and wrap client-owned subtrees with `phx-update="ignore"`.

## Canonical Snippets

### LiveView + Typed Route Params + Cascading Layout
```tsx
import {
  createLiveView,
  createModuleMapRouter,
  Link,
  type ExtractRouteParams,
  type LayoutComponent,
} from "liveviewjs";

type Params = ExtractRouteParams<"/docs/:section/:slug">;

const DocsLayout: LayoutComponent = ({ children, params }) => (
  <div class="shell" data-section={params?.section ?? "guides"}>
    <nav><Link navigate="/">Home</Link></nav>
    <main>{children}</main>
  </div>
);

const docsView = createLiveView<{ section: string; slug: string }, never, never, Params>({
  mount(socket, _session, params) {
    socket.assign({ section: params.section, slug: params.slug });
  },
  handleParams(_url, socket, params) {
    if (params) socket.assign({ section: params.section, slug: params.slug });
  },
  render(ctx) {
    return <h1>{ctx.section} / {ctx.slug}</h1>;
  },
});

export const router = createModuleMapRouter({
  "_layout.tsx": { default: DocsLayout },
  "docs/[section]/[slug].tsx": { default: docsView },
});
```

### Forms, Async, Streams, JS Commands & Uploads
```tsx
// Forms (Zod)
const formFactory = createFormFactory(schema, { as: "contact" });
// <Form id="contact" for={ctx.form} csrfToken={meta.csrfToken} phx-change="validate" phx-auto-recover="validate" phx-submit="save">
//   <Input for={ctx.form} name="email" label="Email" />
// </Form>

// Async
socket.assignAsync("profile", async (signal) => fetchProfile(signal));
// <AsyncResult of={ctx.profile} loading={<p>Loading...</p>} failed={(err) => <p>{err}</p>}>
//   {(profile) => <p>{profile.name}</p>}
// </AsyncResult>

// Streams
socket.stream("events", initialItems);
socket.streamInsert("events", nextItem, { at: 0, limit: 50 });

// Client JS Commands
<button type="button" phx-click={JS.toggle({ to: "#drawer" }).push("toggled")}>Toggle</button>

// Uploads
await socket.allowUpload("docs", { accept: [".pdf", "image/*"], max_entries: 3, auto_upload: true });
// <LiveFileInput upload={meta.uploads.docs} />
```

## Core & AI Agent UI Components (`npx liveviewjs add`)

LiveViewJS ships **19 Core UI components** (`--core`) and **16 AI & Agent components** (`--ai`: `conversation`, `message`, `prompt-input`, `suggestion`, `trace`, `code-block`, `reasoning`, `tool`, `confirmation`, `plan`, `queue`, `sources`, `context`, `checkpoint`, `artifact`, `shimmer`) styled with Tailwind v4 CSS tokens (`theme.css`). Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4.

```bash
npx liveviewjs list --json                        # Discover all components, categories, exports, usage
npx liveviewjs info dialog --json                 # Inspect exports & usage snippet before installing
npx liveviewjs add --core                         # Install 19 Core UI components
npx liveviewjs add --ai                           # Install 16 AI & Agent components
npx liveviewjs add button input dialog --dry-run  # Preview files (auto-includes cn.ts, theme.css, index.ts)
npx liveviewjs add --all --dir src/components/ui  # Copy all components (-a, -d) and sync barrel index.ts
npx liveviewjs add button --overwrite             # Replace existing local files (-f)
```

- **Never install React/Radix UI packages** (`@radix-ui/*`, `lucide-react`, `shadcn`). Use `npx liveviewjs add` and import the copied TSX files from `app/components/ui` (or `src/components/ui`). Import `theme.css` inside your Tailwind v4 stylesheet (`@import "tailwindcss"; @import "./components/ui/theme.css";`) — do not link it as raw CSS.
- **Docs & registry**: `https://www.liveviewjs.com/docs/components`, `https://www.liveviewjs.com/docs/components/cli`, and `https://www.liveviewjs.com/ui-registry.json`.
- **Overlays**: Use `showDialog(id)` / `hideDialog(id)` and `showSheet(id, side)` / `hideSheet(id, side)` (`"top" | "right" | "bottom" | "left"`).
- **Forms**: Pair `TextField`, `TextareaField`, and `SelectField` with `<form novalidate phx-change="validate" phx-submit="save">`.
- **Menus**: Pass `dropdownId={id}` to `DropdownMenuItem` so selecting an item closes the menu.

## Runtime Entrypoints

```ts
import { createLiveViewHandler } from "liveviewjs/web";
import { serveNode } from "liveviewjs/node";        // Node.js 24+
import { serveBun } from "liveviewjs/bun";          // Bun 1.3+
import {
  createWorkerdDurableObjectClass,
  routeWorkerdToDurableObject,
} from "liveviewjs/workerd";                        // Cloudflare Workers + Durable Objects
import {
  createWasmWorkerHost,
  createWasmSocketTransport,
  BroadcastChannelPubSub,
  renderStaticRoutes,
} from "liveviewjs/wasm";                           // Static / Offline Browser Web Worker

// Scaffold with: npx create-liveviewjs my-app --runtime node|bun|workerd|wasm

const handler = createLiveViewHandler({
  router,
  htmlPageTemplate,
  signingSecret: process.env.SESSION_SECRET ?? "change-me",
  allowedOrigins: true,
  cookieOptions: { secure: "auto", sameSite: "lax" },
});
```
