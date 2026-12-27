import "phoenix_html";
import { Socket } from "phoenix";
import { LiveSocket } from "phoenix_live_view";
import { tsxDemoHooks } from "./liveviews/tsx/demoHooks";

const csrfToken = document.querySelector("meta[name='csrf-token']")?.getAttribute("content");
const liveSocket = new LiveSocket("/live", Socket, {
  params: { _csrf_token: csrfToken },
  hooks: tsxDemoHooks,
});

liveSocket.connect();
(window as unknown as { liveSocket?: LiveSocket }).liveSocket = liveSocket;
