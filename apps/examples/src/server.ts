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
*, *::before, *::after { box-sizing: border-box; }
body {
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  margin: 0;
  color: #111827;
  background: #f3f4f6;
  line-height: 1.5;
}
h1, h2, h3 { margin-top: 0; color: #111827; letter-spacing: -0.015em; }
h1 { font-size: 1.75rem; margin-bottom: 12px; }
h2 { font-size: 1.2rem; margin-bottom: 8px; }
h3 { font-size: 1.05rem; margin-bottom: 6px; }
a { color: #2563eb; text-decoration: none; }
a:hover { text-decoration: underline; }

/* Shell Header & Container */
.gallery-header {
  background: #0f172a;
  color: #ffffff;
  padding: 14px 24px;
  border-bottom: 1px solid #1e293b;
  position: sticky;
  top: 0;
  z-index: 20;
}
.gallery-header-inner {
  max-width: 1024px;
  margin: 0 auto;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}
.gallery-header a { color: #ffffff; text-decoration: none; font-weight: 700; font-size: 1rem; }
.gallery-header a:hover { color: #93c5fd; text-decoration: none; }
.gallery-path {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8rem;
  color: #cbd5e1;
  background: #1e293b;
  padding: 3px 10px;
  border-radius: 9999px;
}
.gallery-content {
  max-width: 1024px;
  margin: 28px auto 24px;
  padding: 0 24px;
}

/* Gallery Index Grid */
.gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 16px;
  margin-top: 20px;
}
.gallery-card {
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  padding: 18px 20px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  transition: transform 120ms ease, box-shadow 120ms ease, border-color 120ms ease;
}
.gallery-card:hover {
  transform: translateY(-2px);
  border-color: #93c5fd;
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.08);
}
.gallery-card h2 { margin: 0 0 8px; font-size: 1.05rem; }
.gallery-card p { margin: 0; font-size: 0.9rem; color: #4b5563; }

/* Elevated Demo Cards */
.counter-card,
section[id^="tsx-"],
main[id^="tsx-"],
.streams-demo,
.async-demo,
.js-drawer-demo,
.hooks-demo,
.tsx-uploads,
.tsx-pubsub,
.tsx-static-tracking,
#workspace-summary,
#tsx-router-layouts {
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 14px;
  padding: 24px 28px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
}

/* Status Badges */
.badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: #e5e7eb;
  color: #374151;
}
.badge-idle {
  background: #f3f4f6;
  color: #4b5563;
  border: 1px solid #d1d5db;
}
.badge-synced {
  background: #dcfce7;
  color: #166534;
  border: 1px solid #86efac;
}

/* Big Tabular Counter Outputs (block so never jammed inline next to .badge) */
output#count,
output[id^="clicks-"] {
  display: block;
  font-size: 3rem;
  font-weight: 800;
  line-height: 1.15;
  margin: 14px 0 18px;
  color: #111827;
  font-variant-numeric: tabular-nums;
}

/* Button Rows & Interactive Controls */
.controls,
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0 18px;
}
button {
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid #d1d5db;
  background: #ffffff;
  color: #111827;
  font-size: 0.9rem;
  font-weight: 600;
  margin-right: 6px;
  margin-bottom: 6px;
  transition: background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
}
button:hover {
  background: #f9fafb;
  border-color: #9ca3af;
}
button:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}
button[type="submit"] {
  background: #2563eb;
  border-color: #1d4ed8;
  color: #ffffff;
}
button[type="submit"]:hover {
  background: #1d4ed8;
}

/* Lists: History, Streams, Messages, Uploads, Checklist */
#history,
#events,
#messages,
#selected-files,
#saved-uploads,
#tsx-checklist ul {
  list-style: none;
  padding: 0;
  margin: 16px 0 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
#history {
  flex-direction: row;
  flex-wrap: wrap;
  gap: 6px;
}
#history .history-entry {
  background: #f3f4f6;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 3px 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.85rem;
  color: #374151;
}
#events li,
#messages li,
#selected-files li,
#saved-uploads li,
#tsx-checklist li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}
#tsx-checklist li label {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  margin: 0;
  font-weight: 500;
}
#tsx-checklist li.done {
  color: #6b7280;
  text-decoration: line-through;
  background: #f3f4f6;
}

/* Panel & Stateful LiveComponents Grid */
.panel {
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  overflow: hidden;
  background: #ffffff;
}
.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  background: #f8fafc;
  border-bottom: 1px solid #e5e7eb;
}
.panel-header h2 { margin: 0; }
.panel-body { padding: 20px; }
.panel-footer {
  padding: 12px 20px;
  background: #f8fafc;
  border-top: 1px solid #e5e7eb;
  color: #64748b;
}
.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
}
.cards-grid .counter-card {
  padding: 18px 20px;
  background: #f9fafb;
}

/* Forms, Inputs, Validation & File Drop Targets */
form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 520px;
}
form label {
  display: block;
  font-size: 0.875rem;
  font-weight: 600;
  color: #374151;
  margin-bottom: 4px;
}
input[type="text"],
input[type="email"],
input[type="password"],
input[type="number"],
textarea,
select {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  font-size: 0.95rem;
  color: #111827;
  background: #ffffff;
}
input[type="text"]:focus,
input[type="email"]:focus,
textarea:focus {
  outline: none;
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
}
[phx-drop-target] {
  border: 2px dashed #cbd5e1;
  border-radius: 10px;
  padding: 20px;
  background: #f8fafc;
  text-align: center;
  transition: border-color 120ms ease, background-color 120ms ease;
}
[phx-drop-target].phx-drop-target-active {
  border-color: #2563eb;
  background: #eff6ff;
}
.invalid-feedback,
.entry-error,
[data-phx-error-for] {
  display: block;
  color: #dc2626;
  font-size: 0.85rem;
  font-weight: 500;
  margin-top: 4px;
}
progress {
  width: 140px;
  height: 10px;
  accent-color: #2563eb;
}

/* Banners, Navigation Pills, Router Shell, Drawer, Hooks, Async */
.flash-banner,
#reload-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 10px;
  margin-bottom: 16px;
  font-weight: 500;
}
.flash-banner {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1e40af;
}
#reload-banner {
  background: #fef3c7;
  border: 1px solid #fcd34d;
  color: #92400e;
}
#tsx-navigation nav {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0 18px;
}
#tsx-navigation nav a {
  padding: 6px 14px;
  border-radius: 9999px;
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 600;
  font-size: 0.875rem;
  border: 1px solid #bfdbfe;
}
#tsx-navigation nav a:hover {
  background: #dbeafe;
  text-decoration: none;
}
#tsx-router-shell {
  border: 1px solid #cbd5e1;
  border-radius: 14px;
  overflow: hidden;
  background: #ffffff;
}
.docs-shell-header {
  background: #f1f5f9;
  border-bottom: 1px solid #cbd5e1;
  padding: 10px 20px;
  font-size: 0.875rem;
  color: #334155;
}
.docs-shell-body { padding: 20px; }
.docs-shell-body #tsx-router-layouts {
  border: none;
  box-shadow: none;
  padding: 0;
}
.drawer {
  margin-top: 16px;
  padding: 18px 20px;
  border: 1px solid #cbd5e1;
  border-radius: 12px;
  background: #f8fafc;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 420px;
}
.drawer.is-saved {
  border-color: #22c55e;
  background: #f0fdf4;
}
#telemetry-widget,
#profile-panel {
  padding: 14px 18px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  margin: 12px 0 16px;
}
#hook-notification {
  min-height: 1.5em;
  color: #0369a1;
  font-weight: 600;
}

/* NProgress Bar */
#nprogress { pointer-events: none; }
#nprogress .bar {
  background: #38bdf8;
  position: fixed;
  z-index: 1031;
  top: 0;
  left: 0;
  width: 100%;
  height: 3px;
}

/* Live WebSocket Wire Inspector */
.ws-inspector {
  max-width: 976px;
  margin: 0 auto 40px;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid #1e293b;
  background: #0f172a;
  color: #e2e8f0;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.16);
}
.ws-inspector-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  background: #1e293b;
  border-bottom: 1px solid #334155;
  font-size: 0.85rem;
}
.ws-inspector-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.ws-status {
  padding: 2px 8px;
  border-radius: 9999px;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
}
.ws-status-connected { background: #14532d; color: #86efac; }
.ws-status-connecting { background: #713f12; color: #fde047; }
.ws-status-closed { background: #7f1d1d; color: #fca5a5; }
.ws-url {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
  color: #94a3b8;
}
.ws-counter { color: #cbd5e1; font-size: 0.8rem; }
.ws-inspector-controls button {
  padding: 4px 10px;
  font-size: 0.78rem;
  margin: 0 0 0 6px;
  background: #0f172a;
  color: #e2e8f0;
  border-color: #475569;
}
.ws-inspector-controls button:hover {
  background: #334155;
  border-color: #64748b;
}
.ws-inspector-body {
  max-height: 240px;
  overflow-y: auto;
  padding: 8px 12px;
}
.ws-frame-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
}
.ws-frame {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 6px;
  background: rgba(30, 41, 59, 0.65);
}
.ws-dir {
  font-weight: 700;
  font-size: 0.7rem;
  padding: 1px 6px;
  border-radius: 4px;
}
.ws-dir-sent { background: #1e3a8a; color: #93c5fd; }
.ws-dir-recv { background: #064e3b; color: #6ee7b7; }
.ws-time { color: #64748b; }
.ws-meta { color: #f8fafc; font-weight: 600; }
.ws-payload { color: #cbd5e1; word-break: break-all; }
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
