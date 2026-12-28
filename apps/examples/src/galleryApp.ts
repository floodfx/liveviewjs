import {
  createModuleMapRouter,
  html,
  safe,
  type LiveViewHtmlPageTemplate,
  type PubSub,
} from "liveviewjs";
import { createLiveViewHandler, type WebLiveViewHandler } from "liveviewjs/web";
import {
  getBundledTsxSources,
  normalizeBasePath,
  withBasePath,
  type TsxSourcesMap,
} from "./galleryBasePath";
import {
  createGalleryIndexLiveView,
  createGalleryLayout,
  createWorkspaceSummaryLiveView,
} from "./galleryLayout";
import { createAgentChatLiveView } from "./liveviews/showcase/agent-chat";
import { createHackerNewsLiveView } from "./liveviews/showcase/hacker-news";
import { createLiveDashboardLiveView } from "./liveviews/showcase/live-dashboard";
import { createPresenceRoomLiveView } from "./liveviews/showcase/presence-room";
import { createShopLiveView } from "./liveviews/showcase/shop";
import {
  createMemorySqliteBackend,
  createSqliteStudioLiveView,
  type SqliteNotebookBackend,
} from "./liveviews/showcase/sqlite-studio";
import {
  createMemoryTodosStore,
  createTodosLiveView,
  type TodosStore,
} from "./liveviews/showcase/todos";
import { tsxAsyncLiveView } from "./liveviews/tsx/async";
import { tsxAutocompleteLiveView } from "./liveviews/tsx/autocomplete";
import { tsxChecklistLiveView } from "./liveviews/tsx/checklist";
import { tsxComponentsLiveView } from "./liveviews/tsx/components";
import { tsxCountdownLiveView } from "./liveviews/tsx/countdown";
import { tsxCounterLiveView } from "./liveviews/tsx/counter";
import { tsxDynamicFormLiveView } from "./liveviews/tsx/dynamicForm";
import { tsxFormValidationLiveView } from "./liveviews/tsx/formValidation";
import { tsxHooksLiveView } from "./liveviews/tsx/hooks";
import { tsxJsDrawerLiveView } from "./liveviews/tsx/jsCommands";
import { tsxMapHookLiveView } from "./liveviews/tsx/mapHook";
import { createTsxNavigationLiveView } from "./liveviews/tsx/navigation";
import { createTsxPubSubLiveView, tsxDemoPubSub } from "./liveviews/tsx/pubSub";
import { tsxQrCodeLiveView } from "./liveviews/tsx/qrCode";
import { createTsxRouterLayoutsLiveView, TsxDocsShellLayout } from "./liveviews/tsx/routerLayouts";
import { createTsxSortableTableLiveView } from "./liveviews/tsx/sortableTable";
import { createTsxStaticTrackingLiveView } from "./liveviews/tsx/staticTracking";
import { tsxStreamsLiveView } from "./liveviews/tsx/streams";
import {
  createMemoryUploadsStore,
  createTsxUploadsLiveView,
  type UploadsStore,
} from "./liveviews/tsx/uploads";
import { tsxAiComponentsLiveView } from "./liveviews/tsx/aiComponents";
import { tsxUiComponentsLiveView } from "./liveviews/tsx/uiComponents";
import { tsxVolumeLiveView } from "./liveviews/tsx/volume";

export const WASM_GALLERY_SIGNING_SECRET = "liveviewjs-examples-wasm-gallery-secret";

export const STATIC_PRE_RENDER_ROUTES: readonly string[] = [
  "/",
  "/showcase/agent-chat",
  "/showcase/presence-room",
  "/showcase/hacker-news",
  "/showcase/live-dashboard",
  "/showcase/shop",
  "/showcase/sqlite-studio",
  "/showcase/todos",
  "/counter",
  "/checklist",
  "/volume",
  "/countdown",
  "/qr-code",
  "/autocomplete",
  "/table",
  "/dynamic-form",
  "/map",
  "/components",
  "/ui-components",
  "/ai-components",
  "/forms",
  "/navigation",
  "/workspace",
  "/workspace/summary",
  "/streams",
  "/async",
  "/js-commands",
  "/hooks",
  "/uploads",
  "/pubsub",
  "/static-tracking",
  "/router-layouts/guides/quickstart",
  "/router-layouts/reference/layouts",
  "/router-layouts/reference/router",
];

export interface CreateGalleryRouterOptions {
  basePath?: string;
  uploadsStore?: UploadsStore;
  sqliteNotebookBackend?: SqliteNotebookBackend;
  todosStore?: TodosStore;
  pubSub?: PubSub;
  tsxSources?: TsxSourcesMap;
}

export function createGalleryRouter(options: CreateGalleryRouterOptions = {}) {
  const basePath = normalizeBasePath(options.basePath);
  const pubSub = options.pubSub ?? tsxDemoPubSub;
  const uploadsStore = options.uploadsStore ?? createMemoryUploadsStore("Memory (Node)");
  const sqliteNotebookBackend =
    options.sqliteNotebookBackend ?? createMemorySqliteBackend("Memory (Node)");
  const todosStore = options.todosStore ?? createMemoryTodosStore("Memory (Node)");
  const tsxSources = options.tsxSources ?? getBundledTsxSources();

  const layout = createGalleryLayout({ basePath, tsxSources });
  const indexView = createGalleryIndexLiveView(basePath);
  const agentChatView = createAgentChatLiveView(pubSub);
  const presenceRoomView = createPresenceRoomLiveView(pubSub);
  const hackerNewsView = createHackerNewsLiveView(basePath);
  const liveDashboardView = createLiveDashboardLiveView(basePath);
  const shopView = createShopLiveView(basePath);
  const sqliteStudioView = createSqliteStudioLiveView(sqliteNotebookBackend);
  const todosView = createTodosLiveView(todosStore);
  const navigationView = createTsxNavigationLiveView(basePath);
  const sortableTableView = createTsxSortableTableLiveView(basePath);
  const summaryView = createWorkspaceSummaryLiveView(basePath);
  const uploadsView = createTsxUploadsLiveView(uploadsStore);
  const pubSubView = createTsxPubSubLiveView(pubSub);
  const staticTrackingView = createTsxStaticTrackingLiveView(basePath);
  const routerLayoutsView = createTsxRouterLayoutsLiveView(basePath);

  const router = createModuleMapRouter(
    {
      "_layout.tsx": { default: layout },
      "index.tsx": { default: indexView },
      "showcase/agent-chat.tsx": { default: agentChatView },
      "showcase/presence-room.tsx": { default: presenceRoomView },
      "showcase/hacker-news.tsx": { default: hackerNewsView },
      "showcase/live-dashboard.tsx": { default: liveDashboardView },
      "showcase/shop.tsx": { default: shopView },
      "showcase/sqlite-studio.tsx": { default: sqliteStudioView },
      "showcase/todos.tsx": { default: todosView },
      "counter.tsx": { default: tsxCounterLiveView },
      "checklist.tsx": { default: tsxChecklistLiveView },
      "volume.tsx": { default: tsxVolumeLiveView },
      "countdown.tsx": { default: tsxCountdownLiveView },
      "qr-code.tsx": { default: tsxQrCodeLiveView },
      "autocomplete.tsx": { default: tsxAutocompleteLiveView },
      "table.tsx": { default: sortableTableView },
      "dynamic-form.tsx": { default: tsxDynamicFormLiveView },
      "map.tsx": { default: tsxMapHookLiveView },
      "components.tsx": { default: tsxComponentsLiveView },
      "ui-components.tsx": { default: tsxUiComponentsLiveView },
      "ai-components.tsx": { default: tsxAiComponentsLiveView },
      "forms.tsx": { default: tsxFormValidationLiveView },
      "navigation.tsx": { default: navigationView },
      "workspace.tsx": { default: navigationView },
      "workspace/summary.tsx": { default: summaryView },
      "streams.tsx": { default: tsxStreamsLiveView },
      "async.tsx": { default: tsxAsyncLiveView },
      "js-commands.tsx": { default: tsxJsDrawerLiveView },
      "hooks.tsx": { default: tsxHooksLiveView },
      "uploads.tsx": { default: uploadsView },
      "pubsub.tsx": { default: pubSubView },
      "static-tracking.tsx": { default: staticTrackingView },
      "router-layouts/_layout.tsx": { default: TsxDocsShellLayout },
      "router-layouts/[section]/[slug].tsx": { default: routerLayoutsView },
    },
    basePath ? { prefix: basePath } : undefined
  );

  // Normalize trailing slashes emitted by static hosts (e.g. GitHub Pages / Docusaurus `/examples/counter/`)
  const origMatch = router.match.bind(router);
  router.match = (pathname: string) => {
    const exact = origMatch(pathname);
    if (exact) return exact;
    if (pathname.length > 1 && pathname.endsWith("/")) {
      return origMatch(pathname.replace(/\/+$/, "") || "/");
    }
    return undefined;
  };
  return router;
}

export interface CreateGalleryHtmlPageTemplateOptions {
  basePath?: string;
  clientScript?: string;
  tailwindScript?: string;
}

export function createGalleryHtmlPageTemplate(
  options: CreateGalleryHtmlPageTemplateOptions = {}
): LiveViewHtmlPageTemplate {
  const basePath = normalizeBasePath(options.basePath);
  const tailwindSrc = withBasePath(basePath, options.tailwindScript ?? "/assets/tailwind.js");
  const clientSrc = withBasePath(basePath, options.clientScript ?? "/assets/client.js");
  const fontRegularSrc = withBasePath(
    basePath,
    "/assets/fonts/LibreFranklin-VariableFont_wght.ttf"
  );
  const fontItalicSrc = withBasePath(
    basePath,
    "/assets/fonts/LibreFranklin-Italic-VariableFont_wght.ttf"
  );

  return (title, csrfToken, content) => html`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="csrf-token" content="${csrfToken}" />
        <meta name="liveviewjs-base-path" content="${basePath}" />
        <title data-default="${title.title}" data-suffix="${title.suffix ?? ""}">
          ${title.title}${title.suffix ?? ""}
        </title>
        <style>
          @font-face {
            font-family: "LibreFranklin";
            src: url("${safe(fontRegularSrc)}") format("truetype");
            font-weight: 100 900;
            font-style: normal;
            font-display: swap;
          }
          @font-face {
            font-family: "LibreFranklin";
            src: url("${safe(fontItalicSrc)}") format("truetype");
            font-weight: 100 900;
            font-style: italic;
            font-display: swap;
          }
        </style>
        <script>
          if (new URLSearchParams(window.location.search).get("embed") === "1")
            document.documentElement.classList.add("is-embed");
        </script>
        <script src="${tailwindSrc}"></script>
        <style type="text/tailwindcss">
          @custom-variant dark (&:is(.dark *, [data-theme="dark"] *));
          @theme {
            --color-brand: #0cafba;
            --color-brand-dark: #09909a;
            --color-brand-light: rgba(12, 175, 186, 0.12);
            --font-display: "LibreFranklin", system-ui, -apple-system, sans-serif;
          }
          @theme inline {
            --color-background: var(--background);
            --color-foreground: var(--foreground);
            --color-card: var(--card);
            --color-card-foreground: var(--card-foreground);
            --color-popover: var(--popover);
            --color-popover-foreground: var(--popover-foreground);
            --color-primary: var(--primary);
            --color-primary-foreground: var(--primary-foreground);
            --color-secondary: var(--secondary);
            --color-secondary-foreground: var(--secondary-foreground);
            --color-muted: var(--muted);
            --color-muted-foreground: var(--muted-foreground);
            --color-accent: var(--accent);
            --color-accent-foreground: var(--accent-foreground);
            --color-destructive: var(--destructive);
            --color-destructive-foreground: var(--destructive-foreground);
            --color-border: var(--border);
            --color-input: var(--input);
            --color-ring: var(--ring);
            --radius-sm: calc(var(--radius) - 4px);
            --radius-md: calc(var(--radius) - 2px);
            --radius-lg: var(--radius);
            --radius-xl: calc(var(--radius) + 4px);
          }
          @layer base {
            :root {
              --color-brand: #0cafba;
              --color-brand-dark: #09909a;
              --color-brand-light: rgba(12, 175, 186, 0.12);
              --font-display: "LibreFranklin", system-ui, -apple-system, sans-serif;
              /* LiveViewJS UI Tailwind v4 OKLCH tokens */
              --radius: 0.625rem;
              --background: oklch(1 0 0);
              --foreground: oklch(0.145 0 0);
              --card: oklch(1 0 0);
              --card-foreground: oklch(0.145 0 0);
              --popover: oklch(1 0 0);
              --popover-foreground: oklch(0.145 0 0);
              --primary: oklch(0.585 0.106 197);
              --primary-foreground: oklch(0.99 0 0);
              --secondary: oklch(0.968 0.007 247.896);
              --secondary-foreground: oklch(0.208 0.042 265.755);
              --muted: oklch(0.968 0.007 247.896);
              --muted-foreground: oklch(0.554 0.046 257.417);
              --accent: oklch(0.968 0.007 247.896);
              --accent-foreground: oklch(0.208 0.042 265.755);
              --destructive: oklch(0.577 0.245 27.325);
              --destructive-foreground: oklch(0.985 0 0);
              --border: oklch(0.922 0.008 255);
              --input: oklch(0.922 0.008 255);
              --ring: oklch(0.585 0.106 197);
            }
            .dark,
            [data-theme="dark"] {
              --background: oklch(0.145 0.015 260);
              --foreground: oklch(0.985 0 0);
              --card: oklch(0.195 0.018 260);
              --card-foreground: oklch(0.985 0 0);
              --popover: oklch(0.195 0.018 260);
              --popover-foreground: oklch(0.985 0 0);
              --primary: oklch(0.75 0.12 196);
              --primary-foreground: oklch(0.17 0.03 210);
              --secondary: oklch(0.265 0.02 260);
              --secondary-foreground: oklch(0.985 0 0);
              --muted: oklch(0.265 0.02 260);
              --muted-foreground: oklch(0.708 0.02 255);
              --accent: oklch(0.265 0.02 260);
              --accent-foreground: oklch(0.985 0 0);
              --destructive: oklch(0.704 0.191 22.216);
              --destructive-foreground: oklch(0.985 0 0);
              --border: oklch(1 0 0 / 12%);
              --input: oklch(1 0 0 / 16%);
              --ring: oklch(0.75 0.12 196);
            }
            [data-slot] {
              border-color: var(--border);
              outline-color: color-mix(in oklab, var(--ring) 50%, transparent);
            }
            body {
              @apply bg-slate-50 text-slate-900 antialiased;
            }
            h1 {
              @apply font-display text-2xl font-bold tracking-tight text-slate-900 mb-3;
            }
            h2 {
              @apply font-display text-lg font-semibold tracking-tight text-slate-900 mb-1.5;
            }
            h3 {
              @apply font-display text-base font-semibold text-slate-900 mb-1;
            }
            button:not([data-slot]) {
              @apply inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-800 shadow-xs transition hover:border-slate-400 hover:bg-slate-50 active:bg-slate-100 cursor-pointer;
            }
            button[type="submit"]:not([data-slot]) {
              @apply border-brand bg-brand text-white hover:border-brand-dark hover:bg-brand-dark;
            }
            input[type="text"]:not([data-slot]),
            input[type="email"]:not([data-slot]) {
              @apply block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25;
            }
            label:not([data-slot]) {
              @apply block text-sm font-medium text-slate-700 mb-1;
            }
          }
          .badge {
            @apply inline-flex items-center rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700;
          }
          .history-entry {
            @apply inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-700;
          }
          #tsx-counter output#count {
            @apply my-3 block font-mono text-5xl font-extrabold tracking-tight text-slate-900;
          }
          #tsx-checklist li label {
            @apply mb-0 flex cursor-pointer items-center gap-2.5;
          }
          #events > li {
            @apply flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm;
          }
          .invalid-feedback,
          .entry-error,
          [data-phx-error-for] {
            @apply mt-1 block text-xs font-medium text-rose-600;
          }
          .drawer.is-saved {
            @apply border-brand bg-teal-50/70;
          }
          [phx-drop-target].phx-drop-target-active {
            @apply border-brand bg-teal-50/70;
          }
          #nprogress {
            pointer-events: none;
          }
          #nprogress .bar {
            @apply fixed top-0 left-0 z-50 h-0.5 w-full bg-brand;
          }
          html.is-embed .gallery-header {
            display: none !important;
          }
          html.is-embed .gallery-content {
            margin: 12px auto !important;
            padding: 0 12px !important;
          }
          .embed-only-link {
            display: none;
          }
          html.is-embed .embed-only-link {
            display: inline-flex;
          }
          .gallery-source-panel {
            display: none;
          }
          html.gallery-mode-source .gallery-live-panel {
            display: none !important;
          }
          html.gallery-mode-source .gallery-source-panel {
            display: block !important;
          }
          .gallery-tab {
            transition: none;
          }
          .gallery-tab:hover {
            @apply bg-transparent text-slate-900;
          }
          .gallery-tab.is-active,
          .gallery-tab.is-active:hover {
            @apply bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80;
          }
          #copy-tsx-btn {
            @apply inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/90 px-2.5 py-1 text-xs font-medium text-slate-200 shadow-none transition hover:border-brand hover:bg-slate-800 hover:text-white;
          }
          #copy-tsx-btn.is-copied {
            @apply border-brand bg-brand/20 text-brand;
          }
          #tsx-source-panel pre.shiki {
            margin: 0;
            max-height: 68vh;
            overflow: auto;
            padding: 0.875rem 0;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono",
              "Courier New", monospace;
            font-size: 13px;
            line-height: 1.65;
            background-color: #0d1117 !important;
          }
          #tsx-source-panel pre.shiki code {
            display: block;
            min-width: max-content;
            counter-reset: shiki-line;
          }
          #tsx-source-panel pre.shiki .line {
            display: inline-block;
            width: 100%;
            padding-right: 1.25rem;
            min-height: 1.65em;
          }
          #tsx-source-panel pre.shiki .line:hover {
            background-color: rgba(12, 175, 186, 0.08);
          }
          #tsx-source-panel pre.shiki .line::before {
            counter-increment: shiki-line;
            content: counter(shiki-line);
            display: inline-block;
            width: 3rem;
            margin-right: 1rem;
            padding-right: 0.75rem;
            text-align: right;
            color: #6e7681;
            border-right: 1px solid rgba(148, 163, 184, 0.16);
            user-select: none;
            -webkit-user-select: none;
          }
          .ui-snippet-code pre.shiki {
            margin: 0;
            overflow-x: auto;
            padding: 0.75rem 1rem;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono",
              "Courier New", monospace;
            font-size: 12px;
            line-height: 1.6;
            background-color: #0d1117 !important;
          }
          .ui-snippet-code pre.shiki code {
            display: block;
            min-width: max-content;
          }
        </style>
        <script defer phx-track-static type="module" src="${clientSrc}"></script>
      </head>
      <body>
        ${safe(content)}
      </body>
    </html>`;
}

export interface CreateGalleryHandlerOptions {
  basePath?: string;
  signingSecret: string;
  uploadsStore?: UploadsStore;
  sqliteNotebookBackend?: SqliteNotebookBackend;
  todosStore?: TodosStore;
  pubSub?: PubSub;
  clientScript?: string;
  tailwindScript?: string;
  tsxSources?: TsxSourcesMap;
}

export function createGalleryHandler(options: CreateGalleryHandlerOptions): WebLiveViewHandler {
  const basePath = normalizeBasePath(options.basePath);
  const clientScript = options.clientScript ?? "/assets/client.js";
  const clientAssetKey = clientScript.replace(/^\/+/, "");
  const pubSub = options.pubSub ?? tsxDemoPubSub;

  return createLiveViewHandler({
    router: createGalleryRouter({
      basePath,
      uploadsStore: options.uploadsStore,
      sqliteNotebookBackend: options.sqliteNotebookBackend,
      todosStore: options.todosStore,
      pubSub,
      tsxSources: options.tsxSources,
    }),
    htmlPageTemplate: createGalleryHtmlPageTemplate({
      basePath,
      clientScript,
      tailwindScript: options.tailwindScript,
    }),
    signingSecret: options.signingSecret,
    liveTitleOptions: { title: "LiveViewJS Examples", suffix: " · LiveViewJS" },
    pubSub,
    wsPath: withBasePath(basePath, "/live/websocket"),
    staticManifest: {
      [clientAssetKey]: clientAssetKey,
      "assets/demo-theme.css": "assets/demo-theme-v2.css",
    },
  });
}
