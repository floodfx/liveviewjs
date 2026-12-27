import { createModuleMapRouter, html, safe, type LiveViewHtmlPageTemplate } from "liveviewjs";
import { createLiveViewHandler, type WebLiveViewHandlerOptions } from "liveviewjs/web";
import * as rootLayout from "./routes/_layout";
import * as aboutRoute from "./routes/about";
import * as indexRoute from "./routes/index";

declare const __CLIENT_JS__: string;

export const router = createModuleMapRouter({
  "_layout.tsx": rootLayout,
  "index.tsx": indexRoute,
  "about.tsx": aboutRoute,
});

export const htmlPageTemplate: LiveViewHtmlPageTemplate = (title, csrfToken, content) => html`<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="csrf-token" content="${csrfToken}" />
    <title data-default="${title.title}" data-suffix="${title.suffix ?? ""}">${title.title}${title.suffix ?? ""}</title>
    <script defer phx-track-static type="module" src="/assets/client.js"></script>
  </head>
  <body>${safe(content)}</body>
</html>`;

export function createAppHandler(
  signingSecret: string = "dev-liveviewjs-secret",
  options?: Partial<Pick<WebLiveViewHandlerOptions, "pubSub">>
) {
  return createLiveViewHandler({
    router,
    htmlPageTemplate,
    signingSecret,
    liveTitleOptions: { title: "LiveViewJS App", suffix: " · LiveViewJS" },
    ...options,
  });
}

export function handleStaticAssets(req: Request): Response {
  const url = new URL(req.url);
  if (url.pathname === "/assets/client.js") {
    return new Response(__CLIENT_JS__, {
      status: 200,
      headers: {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "public, max-age=0",
      },
    });
  }
  return new Response("Not Found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
