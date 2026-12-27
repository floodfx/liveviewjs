import type { WsAdaptor, WsHandler } from "liveviewjs";
import { createLiveViewHandler } from "liveviewjs/web";
import { LIVEVIEW_VERSION, pageTemplate, routes, signingSecret, titleOptions } from "./scenarios";
import { sharedPubSub } from "./sharedPubSub";

declare const __EMBEDDED_APP_JS__: string;

const handler = createLiveViewHandler({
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

export async function handleHttpRequest(req: Request): Promise<Response> {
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

  return handler.fetch(req);
}

export function createWsHandler(adaptor: WsAdaptor): WsHandler {
  return handler.createWsHandler(adaptor);
}
