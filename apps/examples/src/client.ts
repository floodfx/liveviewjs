import NProgress from "nprogress";
import "phoenix_html";
import { Socket } from "phoenix";
import { LiveSocket } from "phoenix_live_view";
import { tsxDemoHooks } from "./liveviews/tsx/demoHooks";

interface WireFrameRecord {
  dir: "sent" | "recv";
  topic: string;
  event: string;
  summary: string;
  time: string;
}

const MAX_DISPLAY_FRAMES = 30;

function formatPayloadSummary(data: unknown): { topic: string; event: string; summary: string } {
  if (typeof data === "string") {
    try {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length >= 5) {
        const [, , topic, event, payload] = parsed;
        const compact = JSON.stringify(payload ?? {});
        const truncated = compact.length > 160 ? `${compact.slice(0, 157)}...` : compact;
        return {
          topic: String(topic ?? "-"),
          event: String(event ?? "-"),
          summary: truncated,
        };
      }
    } catch {
      // fall through to raw text summary
    }
    return {
      topic: "-",
      event: "text",
      summary: data.length > 160 ? `${data.slice(0, 157)}...` : data,
    };
  }
  const byteLength =
    data instanceof ArrayBuffer
      ? data.byteLength
      : ArrayBuffer.isView(data)
        ? data.byteLength
        : typeof Blob !== "undefined" && data instanceof Blob
          ? data.size
          : 0;
  return {
    topic: "binary",
    event: "chunk",
    summary: `[binary ${byteLength} bytes]`,
  };
}

function installWebSocketWireInspector() {
  const NativeWebSocket = window.WebSocket;
  if (!NativeWebSocket) return;

  let totalFrames = 0;
  let paused = false;
  let collapsed = false;
  let currentStatus: "connecting" | "connected" | "closed" = "connecting";
  let currentUrl = "/live/websocket";
  const records: WireFrameRecord[] = [];

  function renderInspector() {
    const statusEl = document.getElementById("ws-conn-status");
    const urlEl = document.getElementById("ws-conn-url");
    const countEl = document.getElementById("ws-frame-count");
    const listEl = document.getElementById("ws-frame-list");
    const bodyEl = document.getElementById("ws-inspector-body");
    const pauseBtn = document.getElementById("ws-pause-btn");
    const collapseBtn = document.getElementById("ws-collapse-btn");

    if (statusEl) {
      statusEl.textContent =
        currentStatus === "connected"
          ? "Connected"
          : currentStatus === "closed"
            ? "Disconnected"
            : "Connecting";
      statusEl.className = `ws-status ws-status-${currentStatus}`;
    }
    if (urlEl) {
      urlEl.textContent = currentUrl;
    }
    if (countEl) {
      countEl.textContent = String(totalFrames);
    }
    if (bodyEl) {
      bodyEl.style.display = collapsed ? "none" : "block";
    }
    if (pauseBtn) {
      pauseBtn.textContent = paused ? "Resume" : "Pause";
    }
    if (collapseBtn) {
      collapseBtn.textContent = collapsed ? "Expand" : "Collapse";
    }
    if (listEl) {
      listEl.textContent = "";
      for (const rec of records) {
        const li = document.createElement("li");
        li.className = `ws-frame ws-frame-${rec.dir}`;

        const dirSpan = document.createElement("span");
        dirSpan.className = `ws-dir ws-dir-${rec.dir}`;
        dirSpan.textContent = rec.dir === "sent" ? "↑ SENT" : "↓ RECV";

        const timeSpan = document.createElement("span");
        timeSpan.className = "ws-time";
        timeSpan.textContent = rec.time;

        const metaSpan = document.createElement("span");
        metaSpan.className = "ws-meta";
        metaSpan.textContent = `${rec.topic} · ${rec.event}`;

        const payloadCode = document.createElement("code");
        payloadCode.className = "ws-payload";
        payloadCode.textContent = rec.summary;

        li.append(dirSpan, timeSpan, metaSpan, payloadCode);
        listEl.appendChild(li);
      }
    }
  }

  function recordFrame(dir: "sent" | "recv", data: unknown) {
    totalFrames += 1;
    if (!paused) {
      const { topic, event, summary } = formatPayloadSummary(data);
      const now = new Date();
      const time = now.toTimeString().slice(0, 8);
      records.unshift({ dir, topic, event, summary, time });
      if (records.length > MAX_DISPLAY_FRAMES) {
        records.length = MAX_DISPLAY_FRAMES;
      }
    }
    renderInspector();
  }

  function bindInspectorControls() {
    document.getElementById("ws-pause-btn")?.addEventListener("click", () => {
      paused = !paused;
      renderInspector();
    });
    document.getElementById("ws-clear-btn")?.addEventListener("click", () => {
      records.length = 0;
      totalFrames = 0;
      renderInspector();
    });
    document.getElementById("ws-collapse-btn")?.addEventListener("click", () => {
      collapsed = !collapsed;
      renderInspector();
    });
    renderInspector();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindInspectorControls);
  } else {
    bindInspectorControls();
  }

  class InstrumentedWebSocket extends NativeWebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      try {
        const parsed = new URL(String(url), window.location.href);
        currentUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
      } catch {
        currentUrl = String(url);
      }
      currentStatus = "connecting";
      renderInspector();

      this.addEventListener("open", () => {
        currentStatus = "connected";
        renderInspector();
      });
      this.addEventListener("close", () => {
        currentStatus = "closed";
        renderInspector();
      });
      this.addEventListener("message", (event) => {
        recordFrame("recv", event.data);
      });
    }

    override send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
      recordFrame("sent", data);
      super.send(data as string | Blob | BufferSource);
    }
  }

  window.WebSocket = InstrumentedWebSocket as unknown as typeof WebSocket;
}

installWebSocketWireInspector();

// Progress bar for live navigation and form submissions
NProgress.configure({ showSpinner: false });
window.addEventListener("phx:page-loading-start", () => NProgress.start());
window.addEventListener("phx:page-loading-stop", () => NProgress.done());

const csrfToken = document.querySelector("meta[name='csrf-token']")?.getAttribute("content");
const liveSocket = new LiveSocket("/live", Socket, {
  params: { _csrf_token: csrfToken },
  hooks: tsxDemoHooks,
});

liveSocket.enableDebug();
liveSocket.connect();
(window as unknown as { liveSocket?: LiveSocket }).liveSocket = liveSocket;
