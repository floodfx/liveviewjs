import type { WsAdaptor, WsHandler } from "liveviewjs";
import { createLiveViewHandler } from "liveviewjs/web";
import { LIVEVIEW_VERSION, pageTemplate, routes, signingSecret, titleOptions } from "./scenarios";
import { sharedPubSub } from "./sharedPubSub";

declare const __EMBEDDED_APP_JS__: string;

export const handler = createLiveViewHandler({
  router: routes,
  htmlPageTemplate: pageTemplate,
  signingSecret,
  liveTitleOptions: titleOptions,
  liveViewVersion: LIVEVIEW_VERSION,
  pubSub: sharedPubSub,
  staticManifest: {
    "assets/app.js": "assets/app.js",
    "assets/oracle-track.css": "assets/oracle-track-v2.css",
  },
});

export function handleStaticFallback(req: Request): Response {
  const url = new URL(req.url);

  if (url.pathname === "/assets/app.js") {
    return new Response(__EMBEDDED_APP_JS__, {
      status: 200,
      headers: {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "public, max-age=0",
      },
    });
  }

  if (url.pathname === "/assets/oracle-track-v1.css") {
    return new Response("/* v1 */\n", {
      status: 200,
      headers: {
        "content-type": "text/css; charset=utf-8",
        "cache-control": "public, max-age=0",
      },
    });
  }

  if (url.pathname === "/assets/oracle-track-v2.css") {
    return new Response("/* v2 */\n", {
      status: 200,
      headers: {
        "content-type": "text/css; charset=utf-8",
        "cache-control": "public, max-age=0",
      },
    });
  }

  return new Response("Not Found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

export async function handleHttpRequest(req: Request): Promise<Response> {
  const liveRes = await handler.handleHttp(req);
  if (liveRes) return liveRes;
  return handleStaticFallback(req);
}

export function createWsHandler(adaptor: WsAdaptor): WsHandler {
  return handler.createWsHandler(adaptor);
}
