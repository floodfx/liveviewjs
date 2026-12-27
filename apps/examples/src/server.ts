import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { createModuleMapRouter, html, safe, type LiveViewHtmlPageTemplate } from "liveviewjs";
import { serveNode, type NodeLiveViewServerHandle } from "liveviewjs/node";
import { createLiveViewHandler } from "liveviewjs/web";
import {
  GalleryLayout,
  galleryIndexLiveView,
  workspaceSummaryLiveView,
} from "./galleryLayout";
import { tsxAsyncLiveView } from "./liveviews/tsx/asyncTsx";
import { tsxChecklistLiveView } from "./liveviews/tsx/checklistTsx";
import { tsxComponentsLiveView } from "./liveviews/tsx/componentsTsx";
import { tsxCounterLiveView } from "./liveviews/tsx/counterTsx";
import { tsxFormValidationLiveView } from "./liveviews/tsx/formValidationTsx";
import { tsxHooksLiveView } from "./liveviews/tsx/hooksTsx";
import { tsxJsDrawerLiveView } from "./liveviews/tsx/jsCommandsTsx";
import { tsxNavigationLiveView } from "./liveviews/tsx/navigationTsx";
import { tsxDemoPubSub, tsxPubSubLiveView } from "./liveviews/tsx/pubSubTsx";
import {
  TsxDocsShellLayout,
  tsxRouterLayoutsLiveView,
} from "./liveviews/tsx/routerLayoutsTsx";
import { tsxStaticTrackingLiveView } from "./liveviews/tsx/staticTrackingTsx";
import { tsxStreamsLiveView } from "./liveviews/tsx/streamsTsx";
import { tsxUploadsLiveView } from "./liveviews/tsx/uploadsTsx";

const currentDir = dirname(fileURLToPath(import.meta.url));

export const galleryRouter = createModuleMapRouter({
  "_layout.tsx": { default: GalleryLayout },
  "index.tsx": { default: galleryIndexLiveView },
  "counter.tsx": { default: tsxCounterLiveView },
  "checklist.tsx": { default: tsxChecklistLiveView },
  "components.tsx": { default: tsxComponentsLiveView },
  "forms.tsx": { default: tsxFormValidationLiveView },
  "navigation.tsx": { default: tsxNavigationLiveView },
  "workspace.tsx": { default: tsxNavigationLiveView },
  "workspace/summary.tsx": { default: workspaceSummaryLiveView },
  "streams.tsx": { default: tsxStreamsLiveView },
  "async.tsx": { default: tsxAsyncLiveView },
  "js-commands.tsx": { default: tsxJsDrawerLiveView },
  "hooks.tsx": { default: tsxHooksLiveView },
  "uploads.tsx": { default: tsxUploadsLiveView },
  "pubsub.tsx": { default: tsxPubSubLiveView },
  "static-tracking.tsx": { default: tsxStaticTrackingLiveView },
  "router-layouts/_layout.tsx": { default: TsxDocsShellLayout },
  "router-layouts/[section]/[slug].tsx": { default: tsxRouterLayoutsLiveView },
});

const htmlPageTemplate: LiveViewHtmlPageTemplate = (title, csrfToken, content) => html`<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="csrf-token" content="${csrfToken}" />
    <title data-default="${title.title}" data-suffix="${title.suffix ?? ""}">${title.title}${title.suffix ?? ""}</title>
    <script src="/assets/tailwind.js"></script>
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
    </style>
    <script defer phx-track-static type="module" src="/assets/client.js"></script>
  </head>
  <body>${safe(content)}</body>
</html>`;

export interface GalleryServerHandle {
  url: string;
  port: number;
  close(): Promise<void>;
}

export async function startGalleryServer(options?: {
  port?: number;
  hostname?: string;
}): Promise<GalleryServerHandle> {
  const clientBundlePath = resolve(currentDir, "client.js");
  const clientJs = readFileSync(clientBundlePath, "utf8");
  const tailwindJs = readFileSync(resolve(currentDir, "tailwind.js"), "utf8");

  const handler = createLiveViewHandler({
    router: galleryRouter,
    htmlPageTemplate,
    signingSecret: process.env.SESSION_SECRET ?? "liveviewjs-examples-gallery-secret",
    liveTitleOptions: { title: "LiveViewJS Examples", suffix: " · LiveViewJS" },
    pubSub: tsxDemoPubSub,
    staticManifest: {
      "assets/client.js": "assets/client.js",
      "assets/demo-theme.css": "assets/demo-theme-v2.css",
    },
  });

  const hostname = options?.hostname ?? process.env.HOST ?? "127.0.0.1";
  const requestedPort = options?.port ?? Number.parseInt(process.env.PORT ?? "4000", 10);

  const handle: NodeLiveViewServerHandle = serveNode(handler, {
    port: requestedPort,
    hostname,
    onFallback(req) {
      const url = new URL(req.url);
      if (url.pathname === "/assets/client.js") {
        return new Response(clientJs, {
          status: 200,
          headers: {
            "content-type": "text/javascript; charset=utf-8",
            "cache-control": "public, max-age=0",
          },
        });
      }
      if (url.pathname === "/assets/tailwind.js") {
        return new Response(tailwindJs, {
          status: 200,
          headers: {
            "content-type": "text/javascript; charset=utf-8",
            "cache-control": "public, max-age=0",
          },
        });
      }
      if (url.pathname === "/assets/demo-theme-v1.css") {
        return new Response("/* demo theme v1 (stale) */\n", {
          status: 200,
          headers: {
            "content-type": "text/css; charset=utf-8",
            "cache-control": "public, max-age=0",
          },
        });
      }
      if (url.pathname === "/assets/demo-theme-v2.css") {
        return new Response("/* demo theme v2 (latest) */\n", {
          status: 200,
          headers: {
            "content-type": "text/css; charset=utf-8",
            "cache-control": "public, max-age=0",
          },
        });
      }
      if (url.pathname === "/favicon.ico") {
        return new Response(null, { status: 204 });
      }
      return undefined;
    },
  });

  await new Promise<void>((resolveReady) => {
    if (handle.server.listening) resolveReady();
    else handle.server.once("listening", () => resolveReady());
  });

  const { port } = handle.server.address() as AddressInfo;
  const url = `http://${hostname}:${port}`;
  return {
    url,
    port,
    close: () => handle.close(),
  };
}

const isMainEntry =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMainEntry) {
  startGalleryServer().then(({ url }) => {
    console.log(`LIVEVIEWJS_EXAMPLES_READY=${url}`);
    console.log(`LiveViewJS TSX Examples Gallery running at ${url}`);
  });
}
