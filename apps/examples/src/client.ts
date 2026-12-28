import NProgress from "nprogress";
import "phoenix_html";
import { Socket } from "phoenix";
import { LiveSocket } from "phoenix_live_view";
import { initGalleryTabsUi } from "./galleryClientUi";
import { showcaseDemoHooks } from "./liveviews/showcase/agentPresenceHooks";
import { tsxDemoHooks } from "./liveviews/tsx/demoHooks";
import { mapDemoHooks } from "./liveviews/tsx/mapHookHooks";

initGalleryTabsUi();

// Progress bar for live navigation and form submissions
NProgress.configure({ showSpinner: false });
window.addEventListener("phx:page-loading-start", () => NProgress.start());
window.addEventListener("phx:page-loading-stop", () => NProgress.done());

const csrfToken = document.querySelector("meta[name='csrf-token']")?.getAttribute("content");
const liveSocket = new LiveSocket("/live", Socket, {
  params: { _csrf_token: csrfToken },
  hooks: { ...tsxDemoHooks, ...showcaseDemoHooks, ...mapDemoHooks },
});

liveSocket.enableDebug();
liveSocket.connect();
(window as unknown as { liveSocket?: LiveSocket }).liveSocket = liveSocket;

// Interactive reconnect trigger used by the /static-tracking demo
window.addEventListener("phx:trigger-reconnect", () => {
  const socket = (window as unknown as { liveSocket?: LiveSocket }).liveSocket;
  socket?.disconnect(() => {
    socket.connect();
  });
});
