import "phoenix_html";
import { Socket } from "phoenix";
import { LiveSocket } from "phoenix_live_view";
import { createWasmSocketTransport, type WasmSocketMessageEvent } from "liveviewjs/wasm";

const textEncoder = new TextEncoder();

interface ApplySsrMessage {
  type: "playground:apply-ssr";
  id: number;
  rootHtml: string;
  csrfToken: string;
}

interface ThemeMessage {
  type: "playground:theme";
  theme: "light" | "dark";
}

interface PingMessage {
  type: "playground:ping";
}

let currentCsrfToken = "";
let liveSocket: LiveSocket | null = null;
let reloadGeneration = 0;

function postToParent(message: unknown, transfer?: Transferable[]): void {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(message, window.location.origin, transfer ?? []);
  }
}

function parsePhoenixFrame(raw: string): {
  event: string;
  payload: unknown;
  hasKeyedMove: boolean;
} {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length >= 5) {
      const event = typeof parsed[3] === "string" ? parsed[3] : "frame";
      const payload = parsed[4];
      const hasKeyedMove = typeof raw === "string" && raw.includes('"km":');
      return { event, payload, hasKeyedMove };
    }
    return { event: "json", payload: parsed, hasKeyedMove: false };
  } catch {
    return { event: "raw", payload: raw, hasKeyedMove: false };
  }
}

function emitWireFrame(direction: "in" | "out", raw: string): void {
  const bytes = textEncoder.encode(raw).byteLength;
  const { event, payload, hasKeyedMove } = parsePhoenixFrame(raw);
  // Skip noisy heartbeats in the telemetry viewer unless explicitly useful
  if (event === "heartbeat") return;
  postToParent({
    type: "playground:wire-frame",
    direction,
    event,
    bytes,
    payload,
    raw,
    hasKeyedMove,
    timestamp: Date.now(),
  });
}

const BaseWasmTransport = createWasmSocketTransport({
  connectPort(port: MessagePort, endPointUrl: string) {
    postToParent(
      {
        type: "playground:connect-port",
        url: endPointUrl,
      },
      [port]
    );
  },
});

class TelemetryWasmTransport extends BaseWasmTransport {
  constructor(url: string | URL, protocols?: string | string[]) {
    super(url, protocols);
    this.addEventListener("open", () => {
      postToParent({ type: "playground:connection", connected: true });
    });
    this.addEventListener("message", (event: WasmSocketMessageEvent) => {
      if (typeof event.data === "string") {
        emitWireFrame("in", event.data);
      }
    });
    this.addEventListener("close", () => {
      postToParent({ type: "playground:connection", connected: false });
    });
  }

  override send(data: string | ArrayBuffer | ArrayBufferView | Blob): void {
    if (typeof data === "string") {
      emitWireFrame("out", data);
    }
    super.send(data);
  }
}

function ensureLiveSocket(): LiveSocket {
  if (!liveSocket) {
    liveSocket = new LiveSocket("/live", Socket, {
      transport: TelemetryWasmTransport as unknown as typeof WebSocket,
      params: () => ({ _csrf_token: currentCsrfToken }),
    });
    // Keep console clean inside the playground preview iframe
    liveSocket.disableDebug();
  }
  return liveSocket;
}

function disconnectLiveSocket(socket: LiveSocket): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(finish, 120);
    try {
      socket.disconnect(() => {
        window.clearTimeout(timer);
        finish();
      });
    } catch {
      window.clearTimeout(timer);
      finish();
    }
  });
}

async function applySsrUpdate(msg: ApplySsrMessage): Promise<void> {
  const gen = ++reloadGeneration;
  const socket = ensureLiveSocket();

  // Destroy existing LiveView roots and disconnect socket before swapping DOM
  try {
    (socket as unknown as { destroyAllViews?: () => void }).destroyAllViews?.();
  } catch {
    // Ignore cleanup errors on first mount
  }
  await disconnectLiveSocket(socket);

  // If a newer compile arrived while disconnecting, drop this stale update
  if (gen !== reloadGeneration) {
    return;
  }

  currentCsrfToken = msg.csrfToken;
  let csrfMeta = document.querySelector<HTMLMetaElement>("meta[name='csrf-token']");
  if (!csrfMeta) {
    csrfMeta = document.createElement("meta");
    csrfMeta.name = "csrf-token";
    document.head.appendChild(csrfMeta);
  }
  csrfMeta.content = msg.csrfToken;

  const mountEl = document.getElementById("playground-mount");
  if (!mountEl) return;
  mountEl.innerHTML = msg.rootHtml;

  socket.connect();
  postToParent({ type: "playground:applied", id: msg.id });
}

window.addEventListener("message", (event: MessageEvent) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data as ApplySsrMessage | ThemeMessage | PingMessage | null;
  if (!data || typeof data !== "object") return;

  if (data.type === "playground:ping") {
    postToParent({ type: "playground:preview-ready" });
    return;
  }

  if (data.type === "playground:theme") {
    document.documentElement.dataset.theme = data.theme === "dark" ? "dark" : "light";
    return;
  }

  if (data.type === "playground:apply-ssr") {
    void applySsrUpdate(data);
  }
});

postToParent({ type: "playground:preview-ready" });
