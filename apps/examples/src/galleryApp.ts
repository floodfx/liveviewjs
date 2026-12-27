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
import { tsxAsyncLiveView } from "./liveviews/tsx/asyncTsx";
import { tsxChecklistLiveView } from "./liveviews/tsx/checklistTsx";
import { tsxComponentsLiveView } from "./liveviews/tsx/componentsTsx";
import { tsxCounterLiveView } from "./liveviews/tsx/counterTsx";
import { tsxFormValidationLiveView } from "./liveviews/tsx/formValidationTsx";
import { tsxHooksLiveView } from "./liveviews/tsx/hooksTsx";
import { tsxJsDrawerLiveView } from "./liveviews/tsx/jsCommandsTsx";
import { createTsxNavigationLiveView } from "./liveviews/tsx/navigationTsx";
import { createTsxPubSubLiveView, tsxDemoPubSub } from "./liveviews/tsx/pubSubTsx";
import {
  createTsxRouterLayoutsLiveView,
  TsxDocsShellLayout,
} from "./liveviews/tsx/routerLayoutsTsx";
import { createTsxStaticTrackingLiveView } from "./liveviews/tsx/staticTrackingTsx";
import { tsxStreamsLiveView } from "./liveviews/tsx/streamsTsx";
import {
  createMemoryUploadsStore,
  createTsxUploadsLiveView,
  type UploadsStore,
} from "./liveviews/tsx/uploadsTsx";

export const WASM_GALLERY_SIGNING_SECRET = "liveviewjs-examples-wasm-gallery-secret";

export const STATIC_PRE_RENDER_ROUTES: readonly string[] = [
  "/",
  "/counter",
  "/checklist",
  "/components",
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
  pubSub?: PubSub;
  tsxSources?: TsxSourcesMap;
}

export function createGalleryRouter(options: CreateGalleryRouterOptions = {}) {
  const basePath = normalizeBasePath(options.basePath);
  const pubSub = options.pubSub ?? tsxDemoPubSub;
  const uploadsStore = options.uploadsStore ?? createMemoryUploadsStore("Memory (Node)");
  const tsxSources = options.tsxSources ?? getBundledTsxSources();

  const layout = createGalleryLayout({ basePath, tsxSources });
  const indexView = createGalleryIndexLiveView(basePath);
  const navigationView = createTsxNavigationLiveView(basePath);
  const summaryView = createWorkspaceSummaryLiveView(basePath);
  const uploadsView = createTsxUploadsLiveView(uploadsStore);
  const pubSubView = createTsxPubSubLiveView(pubSub);
  const staticTrackingView = createTsxStaticTrackingLiveView(basePath);
  const routerLayoutsView = createTsxRouterLayoutsLiveView(basePath);

  const router = createModuleMapRouter(
    {
      "_layout.tsx": { default: layout },
      "index.tsx": { default: indexView },
      "counter.tsx": { default: tsxCounterLiveView },
      "checklist.tsx": { default: tsxChecklistLiveView },
      "components.tsx": { default: tsxComponentsLiveView },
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

  return (title, csrfToken, content) => html`<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="csrf-token" content="${csrfToken}" />
    <meta name="liveviewjs-base-path" content="${basePath}" />
    <title data-default="${title.title}" data-suffix="${title.suffix ?? ""}">${title.title}${title.suffix ?? ""}</title>
    <script>if (new URLSearchParams(window.location.search).get("embed") === "1") document.documentElement.classList.add("is-embed");</script>
    <script src="${tailwindSrc}"></script>
    <style type="text/tailwindcss">
      @layer base {
        body { @apply bg-slate-100 text-slate-900 antialiased; }
        h1 { @apply text-2xl font-bold tracking-tight text-slate-900 mb-3; }
        h2 { @apply text-lg font-semibold tracking-tight text-slate-900 mb-1.5; }
        h3 { @apply text-base font-semibold text-slate-900 mb-1; }
        button { @apply inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-800 shadow-xs transition hover:bg-slate-50 active:bg-slate-100 cursor-pointer; }
        button[type="submit"] { @apply border-blue-600 bg-blue-600 text-white hover:bg-blue-700; }
        input[type="text"], input[type="email"] { @apply block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20; }
        label { @apply block text-sm font-medium text-slate-700 mb-1; }
      }
      .badge { @apply inline-flex items-center rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700; }
      .badge-idle { @apply bg-slate-200 text-slate-700; }
      .badge-synced { @apply bg-emerald-100 text-emerald-800; }
      .history-entry { @apply inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-700; }
      #tsx-counter output#count { @apply my-3 block font-mono text-5xl font-extrabold tracking-tight text-slate-900; }
      #tsx-checklist li label { @apply mb-0 flex cursor-pointer items-center gap-2.5; }
      #events > li { @apply flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm; }
      .invalid-feedback, .entry-error, [data-phx-error-for] { @apply mt-1 block text-xs font-medium text-rose-600; }
      .drawer.is-saved { @apply border-emerald-500 bg-emerald-50; }
      [phx-drop-target].phx-drop-target-active { @apply border-blue-600 bg-blue-50; }
      #nprogress { pointer-events: none; }
      #nprogress .bar { @apply fixed top-0 left-0 z-50 h-0.5 w-full bg-sky-400; }
      html.is-embed .gallery-header { display: none !important; }
      html.is-embed .gallery-content { margin: 12px auto !important; padding: 0 12px !important; }
      .embed-only-link { display: none; }
      html.is-embed .embed-only-link { display: inline-flex; }
      .gallery-source-panel { display: none; }
      html.gallery-mode-source .gallery-live-panel { display: none !important; }
      html.gallery-mode-source .gallery-source-panel { display: block !important; }
      .gallery-tab.is-active { @apply bg-white text-slate-900 shadow-xs; }
    </style>
    <script defer phx-track-static type="module" src="${clientSrc}"></script>
  </head>
  <body>${safe(content)}</body>
</html>`;
}

export interface CreateGalleryHandlerOptions {
  basePath?: string;
  signingSecret: string;
  uploadsStore?: UploadsStore;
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
