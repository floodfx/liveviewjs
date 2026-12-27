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

const galleryStyles = `
body { font-family: system-ui, -apple-system, sans-serif; margin: 0; color: #111827; background: #f9fafb; }
.gallery-header { background: #111827; color: #ffffff; padding: 14px 24px; }
.gallery-header-inner { max-width: 1024px; margin: 0 auto; display: flex; justify-content: space-between; align-items: center; }
.gallery-header a { color: #ffffff; text-decoration: none; font-weight: 700; }
.gallery-path { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 0.875rem; color: #9ca3af; }
.gallery-content { max-width: 1024px; margin: 24px auto; padding: 0 24px 48px; }
.gallery-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; margin-top: 20px; }
.gallery-card { background: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px; }
.gallery-card h2 { margin: 0 0 8px; font-size: 1.05rem; }
.gallery-card a { color: #2563eb; text-decoration: none; }
.gallery-card p { margin: 0; font-size: 0.9rem; color: #4b5563; }
button { cursor: pointer; padding: 6px 12px; border-radius: 6px; border: 1px solid #d1d5db; background: #ffffff; margin-right: 6px; }
`;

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
    <style>${safe(galleryStyles)}</style>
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

  const handler = createLiveViewHandler({
    router: galleryRouter,
    htmlPageTemplate,
    signingSecret: process.env.SESSION_SECRET ?? "liveviewjs-examples-gallery-secret",
    liveTitleOptions: { title: "LiveViewJS Examples", suffix: " · LiveViewJS" },
    pubSub: tsxDemoPubSub,
    staticManifest: {
      "assets/client.js": "assets/client.js",
    },
  });

  const hostname = options?.hostname ?? "127.0.0.1";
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
