import NProgress from "nprogress";
import "phoenix_html";
import { Socket } from "phoenix";
import { LiveSocket } from "phoenix_live_view";
import { createWasmSocketTransport, type WasmSocketMessageEvent } from "liveviewjs/wasm";
import { normalizeBasePath, withBasePath } from "./galleryBasePath";
import { initGalleryTabsUi } from "./galleryClientUi";
import { showcaseDemoHooks } from "./liveviews/showcase/agentPresenceHooks";
import { tsxDemoHooks } from "./liveviews/tsx/demoHooks";
import { mapDemoHooks } from "./liveviews/tsx/mapHookHooks";

export type RecordedWasmFrame =
  | { type: "open" }
  | { type: "close" }
  | { direction: "client-to-server"; encoding: "text"; payload: string }
  | { direction: "client-to-server"; encoding: "binary"; base64: string }
  | { direction: "server-to-client"; encoding: "text"; payload: string };

declare global {
  interface Window {
    liveSocket?: LiveSocket;
    __liveviewjsWasmFrames?: RecordedWasmFrame[];
    __liveviewjsWasmWsUrl?: string;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

initGalleryTabsUi();

// Progress bar for live navigation and form submissions
NProgress.configure({ showSpinner: false });
window.addEventListener("phx:page-loading-start", () => NProgress.start());
window.addEventListener("phx:page-loading-stop", () => NProgress.done());

const rawBasePath =
  document.querySelector("meta[name='liveviewjs-base-path']")?.getAttribute("content") ?? "";
const basePath = normalizeBasePath(rawBasePath);
const workerUrl = withBasePath(basePath, "/assets/worker-wasm.js");
const liveEndPoint = withBasePath(basePath, "/live");

const worker = new Worker(workerUrl, { type: "module" });
const BaseWasmTransport = createWasmSocketTransport({ worker });

window.__liveviewjsWasmFrames = [];

class InstrumentedWasmTransport extends BaseWasmTransport {
  constructor(url: string | URL, protocols?: string | string[]) {
    super(url, protocols);
    window.__liveviewjsWasmWsUrl = typeof url === "string" ? url : url.toString();
    this.addEventListener("open", () => {
      window.__liveviewjsWasmFrames?.push({ type: "open" });
    });
    this.addEventListener("message", (event: WasmSocketMessageEvent) => {
      if (typeof event.data === "string") {
        window.__liveviewjsWasmFrames?.push({
          direction: "server-to-client",
          encoding: "text",
          payload: event.data,
        });
      }
    });
    this.addEventListener("close", () => {
      window.__liveviewjsWasmFrames?.push({ type: "close" });
    });
  }

  override send(data: string | ArrayBuffer | ArrayBufferView | Blob): void {
    if (typeof data === "string") {
      window.__liveviewjsWasmFrames?.push({
        direction: "client-to-server",
        encoding: "text",
        payload: data,
      });
    } else if (data instanceof ArrayBuffer) {
      window.__liveviewjsWasmFrames?.push({
        direction: "client-to-server",
        encoding: "binary",
        base64: bytesToBase64(new Uint8Array(data)),
      });
    } else if (ArrayBuffer.isView(data)) {
      window.__liveviewjsWasmFrames?.push({
        direction: "client-to-server",
        encoding: "binary",
        base64: bytesToBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)),
      });
    } else if (typeof Blob !== "undefined" && data instanceof Blob) {
      void data.arrayBuffer().then((buf) => {
        window.__liveviewjsWasmFrames?.push({
          direction: "client-to-server",
          encoding: "binary",
          base64: bytesToBase64(new Uint8Array(buf)),
        });
      });
    }
    super.send(data);
  }
}

const csrfToken = document.querySelector("meta[name='csrf-token']")?.getAttribute("content");
const liveSocket = new LiveSocket(liveEndPoint, Socket, {
  transport: InstrumentedWasmTransport as unknown as typeof WebSocket,
  params: { _csrf_token: csrfToken },
  hooks: { ...tsxDemoHooks, ...showcaseDemoHooks, ...mapDemoHooks },
});

liveSocket.enableDebug();
liveSocket.connect();
window.liveSocket = liveSocket;

// Interactive reconnect trigger used by the /static-tracking demo
window.addEventListener("phx:trigger-reconnect", () => {
  window.liveSocket?.disconnect(() => {
    window.liveSocket?.connect();
  });
});
