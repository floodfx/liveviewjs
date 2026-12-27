---
sidebar_position: 4
---

# Routing and Cascading Layouts

LiveViewJS supports three composable ways to map URL paths to LiveViews, all backed by the same zero-dependency `URLPattern` matcher and deterministic specificity ordering (`static > :param > *`):

1. **Plain route maps** (`LiveViewRouter`) for quick setups.
2. **Typed route definitions** (`defineRoute` + `createRoutesRouter`) with compile-time `ExtractRouteParams<Pattern>` inference.
3. **File-convention routers** (`createModuleMapRouter` for Node.js, Bun, and Cloudflare Workers; `createFileSystemRouter` / `createFileSystemRouterAsync` for Node.js disk scanning) with automatic cascading `_layout.tsx` discovery.

## Typed Route Parameters

`ExtractRouteParams<Pattern>` infers parameter shapes directly from `:param`, `[param]`, `[...slug]`, and `*` patterns:

```tsx
import {
  createLiveView,
  createRoutesRouter,
  defineRoute,
  type ExtractRouteParams,
} from "liveviewjs";

type DocsParams = ExtractRouteParams<"/docs/:section/:slug">;

const docsLiveView = createLiveView<
  { section: string; slug: string },
  never,
  never,
  DocsParams
>({
  mount(socket, _session, params) {
    socket.assign({
      section: params.section,
      slug: params.slug,
    });
  },
  handleParams(_url, socket, params) {
    if (params) {
      socket.assign({ section: params.section, slug: params.slug });
    }
  },
  render(ctx) {
    return (
      <article>
        <h1>
          {ctx.section} / {ctx.slug}
        </h1>
      </article>
    );
  },
});

export const router = createRoutesRouter([
  defineRoute("/docs/:section/:slug", docsLiveView),
]);
```

## File-Convention Mapping

`normalizeFilePathToRoute` converts file paths to canonical URL patterns:

| File Path | Route Pattern | Extracted Params |
| --- | --- | --- |
| `index.tsx` | `/` | `{}` |
| `about.tsx` | `/about` | `{}` |
| `users/index.tsx` | `/users` | `{}` |
| `users/[id].tsx` | `/users/:id` | `{ id: string }` |
| `docs/[...slug].tsx` | `/docs/*` | `{ slug: string, "*": string }` |

Files matching `*.test.*`, `*.spec.*`, `*.d.ts`, or starting with `_` (except `_layout.{tsx,ts,jsx,js}`) are ignored automatically.

## Cross-Runtime Module Map Router & Cascading Layouts

`createModuleMapRouter` has zero filesystem dependencies, so the exact same router works in Node.js, Bun, and Cloudflare Workers:

```tsx
import {
  createModuleMapRouter,
  Link,
  type LayoutComponent,
} from "liveviewjs";
import * as rootLayout from "./routes/_layout";
import * as homePage from "./routes/index";
import * as docsLayout from "./routes/docs/_layout";
import * as docsPage from "./routes/docs/[section]/[slug]";

export const RootLayout: LayoutComponent = ({ children, params }) => (
  <div class="app-shell" data-section={params?.section ?? "home"}>
    <nav>
      <Link navigate="/">Home</Link>
      <Link navigate="/docs/guides/quickstart">Docs</Link>
    </nav>
    <main>{children}</main>
  </div>
);

export const router = createModuleMapRouter({
  "_layout.tsx": rootLayout,
  "index.tsx": homePage,
  "docs/_layout.tsx": docsLayout,
  "docs/[section]/[slug].tsx": docsPage,
});
```

### Opting Out or Adding Per-View Layouts

A LiveView can opt out of all inherited `_layout.tsx` wrappers with `layout: false`, or append a view-specific wrapper:

```tsx
export const printView = createLiveView({
  layout: false,
  render() {
    return <main>Printable view without outer chrome</main>;
  },
});
```

## Node.js File-System Discovery

When running on Node.js, you can also scan a directory directly from disk with `createFileSystemRouter` (CommonJS) or `createFileSystemRouterAsync` (ESM):

```ts
import { createFileSystemRouterAsync } from "liveviewjs/node";

const router = await createFileSystemRouterAsync("./app/routes");
```

## Combining Routers

Use `mergeRouters` to combine file-convention routers with explicit route objects while keeping deterministic specificity ordering:

```ts
import { mergeRouters } from "liveviewjs";

const router = mergeRouters(fileRouter, {
  "/health-live": healthLiveView,
});
```
