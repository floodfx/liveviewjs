# LiveViewJS Agent Reference

> Offline guide shipped inside `node_modules/liveviewjs/AGENTS.md` for AI coding agents working on LiveViewJS apps.

## Mental Model

LiveViewJS renders **TSX templates exclusively on the server** and keeps the browser in sync over a persistent WebSocket connection:

1. **Initial HTTP request** (`GET /...`): runs `mount` -> `handleParams` -> `render`, returning full SSR HTML (fast first paint, works before JS connects).
2. **WebSocket mount**: browser connects `LiveSocket`, server runs `mount` (`socket.connected === true`) -> `handleParams` -> `render`.
3. **Interactive updates**: DOM events (`phx-click`, `phx-change`, `phx-submit`, `phx-keydown`, etc.) travel to `handleEvent(event, socket)`. Server updates state with `socket.assign(...)`, `socket.stream(...)`, or `socket.assignAsync(...)`. Only changed dynamic slots are diffed and patched in the browser DOM.

TypeScript config requirement:
```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "liveviewjs"
  }
}
```
And include `liveViewVitePlugin()` (Vite) or `liveViewEsbuildPlugin()` (esbuild) from `"liveviewjs/vite"` so `.tsx` compiles to flat static-hoisted `html` templates.

## Subpath Import Map

| Import Path | Exports |
| --- | --- |
| `"liveviewjs"` | `createLiveView`, `createLiveComponent`, `createModuleMapRouter`, `defineRoute`, `createRoutesRouter`, `mergeRouters`, `createForm`, `zodChangeset`, `AsyncResult`, `JS`, `defineHooks`, `Link`, `Form`, `Input`, `ErrorTag`, `CsrfInput`, `LiveFileInput`, `LiveImgPreview`, `SingleProcessPubSub`, `BroadcastChannelPubSub`, `createDistributedPubSub`, `html`, `safe` |
| `"liveviewjs/web"` | `createLiveViewHandler`, `WebLiveViewHandler`, `WebHmacSerDe`, `MemorySessionStore`, `MemoryFileSystemAdaptor`, `isOriginAllowed`, `staticChanged`, `getConnectParams` |
| `"liveviewjs/node"` | `serveNode`, `NodeExpressLiveViewServer`, `NodeFileSystemAdaptor`, `NodeJwtSerDe`, `RedisPubSub`, `createFileSystemRouter`, `createFileSystemRouterAsync`, `scanRouteFiles` |
| `"liveviewjs/bun"` | `serveBun`, `BunWebSocketAdaptor` |
| `"liveviewjs/workerd"` | `createWorkerdHandler`, `WorkerdWebSocketAdaptor`, `createWorkerdDurableObjectClass`, `routeWorkerdToDurableObject` |
| `"liveviewjs/wasm"` | `createWasmWorkerHost`, `createWasmSocketTransport`, `WasmMessagePortAdaptor`, `BroadcastChannelPubSub`, `renderStaticRoutes` |
| `"liveviewjs/vite"` | `liveViewVitePlugin`, `liveViewPlugin`, `liveViewEsbuildPlugin`, `compileTsxToLiveView`, `createHotReloadLiveViewProxy` |
| `"liveviewjs/jsx-runtime"` | Automatic JSX runtime (configured via `"jsxImportSource": "liveviewjs"`) |

## Anti-Hallucination Guardrails (READ CAREFULLY)

- **NEVER use React hooks or client-side React event handlers**:
  - Do NOT write `useState`, `useEffect`, `useRef`, `useMemo`, `useCallback`, or `createRoot`.
  - Do NOT write `onClick={...}`, `onChange={...}`, or `onSubmit={...}` expecting JS closures to run in the browser.
  - Instead, store state on the server via `socket.assign(...)`, `socket.stream(...)`, or `socket.assignAsync(...)`, and bind DOM interactions with `phx-click="event-name"`, `phx-change="validate"`, `phx-submit="save"`, `phx-value-id={item.id}`, `phx-target={meta.myself}`, or `JS.toggle({ to: "#drawer" })`.
- **NEVER import retired v0.10 packages**:
  - Do NOT import `@liveviewjs/core`, `@liveviewjs/express`, `@liveviewjs/deno`, `@liveviewjs/gen`, or `@liveviewjs/lambda-examples`.
  - Every API is exported from the single `"liveviewjs"` package and its subpaths above.
- **ALWAYS pass `meta.csrfToken` into forms** (`<Form for={form} csrfToken={meta.csrfToken} phx-change="validate" phx-submit="save">`).
- **ALWAYS attach `phx-update="stream"` and an `id` on stream containers** (`<ul id="items" phx-update="stream">{meta.streams.items.map(([domId, item]) => <li id={domId}>{item.name}</li>)}</ul>`).

## Canonical Patterns

### LiveView (`createLiveView`)
```tsx
import { createLiveView } from "liveviewjs";

export const counterView = createLiveView<{ count: number }, { type: "inc" }>({
  mount(socket) {
    socket.assign({ count: 0 });
  },
  handleEvent(event, socket) {
    if (event.type === "inc") socket.assign({ count: socket.context.count + 1 });
  },
  render(ctx) {
    return (
      <main>
        <output>{ctx.count}</output>
        <button type="button" phx-click="inc">+1</button>
      </main>
    );
  },
});
```

### Forms & Validation (`zodChangeset` + `createForm` + `<Form>`)
```tsx
import { createForm, ErrorTag, Form, Input, zodChangeset } from "liveviewjs";
import { z } from "zod";

const ProfileSchema = z.object({ name: z.string().min(2) });
// In mount/handleEvent: const form = createForm(zodChangeset(ProfileSchema, data, params, action));
// In render:
<Form for={ctx.form} csrfToken={meta.csrfToken} phx-change="validate" phx-submit="save">
  <Input for={ctx.form} name="name" />
  <ErrorTag for={ctx.form} name="name" />
  <button type="submit">Save</button>
</Form>
```

### Navigation (`<Link>` + `socket.pushPatch` / `socket.pushNavigate`)
```tsx
<Link patch="/docs/guides/routing?mode=compact">In-place patch</Link>
<Link navigate="/about">Live navigate</Link>
```

### Async State (`socket.assignAsync` + `<AsyncResult>`)
```tsx
// In mount/handleEvent:
socket.assignAsync("profile", async () => await loadProfile());
// In render:
<AsyncResult of={ctx.profile} loading={() => <p>Loading...</p>} failed={(err) => <p>{err}</p>}>
  {(profile) => <p>{profile.name}</p>}
</AsyncResult>
```

### Client JS Commands (`JS`) & File Uploads (`<LiveFileInput>`)
```tsx
<button type="button" phx-click={JS.toggle({ to: "#panel" }).push("opened")}>Toggle</button>
<LiveFileInput upload={meta.uploads.avatar} />
```

### Cross-Runtime Routing, Layouts & Handler
```tsx
import { createModuleMapRouter, html, safe, type LayoutComponent } from "liveviewjs";
import { createLiveViewHandler } from "liveviewjs/web";

const RootLayout: LayoutComponent = ({ children }) => <div class="shell">{children}</div>;
const router = createModuleMapRouter({
  "_layout.tsx": { default: RootLayout },
  "index.tsx": { default: counterView },
});

export const handler = createLiveViewHandler({
  router,
  signingSecret: process.env.SESSION_SECRET ?? "dev-secret",
  htmlPageTemplate: (title, csrf, content) => html`<!DOCTYPE html>
    <html><head><meta name="csrf-token" content="${csrf}" /><title>${title.title}</title>
    <script defer phx-track-static src="/assets/client.js"></script></head>
    <body>${safe(content)}</body></html>`,
});
```
Serve `handler` with `serveNode(handler)` (`liveviewjs/node`), `serveBun(handler)` (`liveviewjs/bun`), `createWorkerdHandler(handler)` / `createWorkerdDurableObjectClass(...)` (`liveviewjs/workerd`), or run entirely client-side inside a browser Web Worker with `createWasmWorkerHost({ handler })` + `createWasmSocketTransport({ worker })` + `renderStaticRoutes(...)` (`liveviewjs/wasm`).

## UI Components (`npx liveviewjs add`)

LiveViewJS ships **19 Core UI components** (`npx liveviewjs add --core`) and **16 AI & Agent components** (`npx liveviewjs add --ai`) styled with Tailwind v4 semantic CSS tokens (`theme.css`) and zero client-side React dependencies. Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4.

```bash
npx liveviewjs list --json                        # Discover all components, categories, exports, usage
npx liveviewjs info dialog --json                 # Inspect one component before installing
npx liveviewjs add --core                         # Install 19 Core UI components
npx liveviewjs add --ai                           # Install 16 AI & Agent UI components
npx liveviewjs add button input dialog --dry-run  # Preview files (auto-includes cn.ts, theme.css, index.ts)
npx liveviewjs add --all --dir src/components/ui  # Install all components into a custom directory (-d, --all/-a)
npx liveviewjs add button --overwrite             # Replace existing local files (-f)
```

- **Owned files**: `add` copies TSX source files into `app/components/ui/` (or `src/components/ui/`), auto-includes `cn.ts` and `theme.css`, and keeps `index.ts` synced across incremental `add` calls. Import `theme.css` inside your Tailwind v4 stylesheet (`@import "tailwindcss"; @import "./components/ui/theme.css";`) — it uses Tailwind v4 directives and must not be linked as raw CSS.
- **Docs & registry**: `https://www.liveviewjs.com/docs/components` (per-component props & CLI reference) and `https://www.liveviewjs.com/ui-registry.json`.
- **UI Anti-Hallucination Guardrails**:
  - **NEVER install React/Radix UI libraries** (`@radix-ui/*`, `lucide-react`, `shadcn`). Use `npx liveviewjs add <names...>`.
  - Use `showDialog(id)` / `hideDialog(id)` and `showSheet(id, side)` / `hideSheet(id, side)` (`"top" | "right" | "bottom" | "left"`) for zero-roundtrip overlays instead of client boolean state.
  - Pair `TextField`, `TextareaField`, and `SelectField` with `<form novalidate phx-change="validate" phx-submit="save">` for server-side validation.
  - Pass `dropdownId={id}` to `DropdownMenuItem` so selecting an item closes the menu automatically.

```tsx
import { Button, Dialog, TextField, hideDialog, showDialog } from "../components/ui";

<Button phx-click={showDialog("invite-dialog")}>Invite</Button>
<Dialog id="invite-dialog" title="Invite teammate">
  <form novalidate phx-change="validate" phx-submit="invite" class="grid gap-3">
    <TextField id="email" name="email" type="email" label="Email" value={ctx.email} error={ctx.error} />
    <Button type="submit" phx-click={hideDialog("invite-dialog")}>Send</Button>
  </form>
</Dialog>
```
