import "phoenix_html";
import { Socket } from "phoenix";
import { LiveSocket } from "phoenix_live_view";

const OracleHook = {
  appendLog(entry) {
    const logEl = document.getElementById("hook-log");
    if (!logEl) return;
    const prev = logEl.textContent ? logEl.textContent.trim() : "";
    logEl.textContent = prev ? `${prev},${entry}` : entry;
  },
  mounted() {
    this.count = 0;
    this.appendLog("mounted");

    const ignoredEl = document.getElementById("ignored-box");
    if (ignoredEl && !ignoredEl.querySelector("#client-only-node")) {
      const node = document.createElement("span");
      node.id = "client-only-node";
      node.textContent = "client-preserved";
      ignoredEl.appendChild(node);
    }

    this.handleEvent("server-notify", ({ note }) => {
      const target = document.getElementById("hook-server-event");
      if (target) target.textContent = String(note);
    });

    this.onPushClick = () => {
      this.count += 1;
      this.pushEvent("hook-ping", { count: this.count }, (reply) => {
        const replyEl = document.getElementById("hook-reply");
        if (replyEl) replyEl.textContent = String(reply?.ack ?? "");
      });
    };

    const pushBtn = document.getElementById("hook-push-btn");
    if (pushBtn) {
      pushBtn.addEventListener("click", this.onPushClick);
    }
  },
  updated() {
    this.appendLog("updated");
  },
  disconnected() {
    this.appendLog("disconnected");
  },
  reconnected() {
    this.appendLog("reconnected");
  },
  destroyed() {
    const pushBtn = document.getElementById("hook-push-btn");
    if (pushBtn && this.onPushClick) {
      pushBtn.removeEventListener("click", this.onPushClick);
    }
    this.appendLog("destroyed");
  },
};

const ComponentTargetHook = {
  appendTiming(entry) {
    const logEl = document.getElementById("hook-timing-log");
    if (!logEl) return;
    const prev = logEl.textContent ? logEl.textContent.trim() : "";
    logEl.textContent = prev ? `${prev},${entry}` : entry;
  },
  currentCount() {
    return document.getElementById("component-count")?.textContent?.trim() ?? "";
  },
  mounted() {
    this.step = 0;
    this.appendTiming(`mounted:${this.currentCount()}`);

    this.onPushToClick = () => {
      this.step += 1;
      const target = this.el.dataset.targetSelector || "#hook-component-card";
      this.pushEventTo(target, "component-ping", { step: this.step }, (reply) => {
        const replyEl = document.getElementById("hook-component-reply");
        if (replyEl) replyEl.textContent = String(reply?.ack ?? "");
      });
    };

    const btn = document.getElementById("component-hook-push-btn");
    if (btn) {
      btn.addEventListener("click", this.onPushToClick);
    }
  },
  beforeUpdate() {
    this.appendTiming(`before:${this.currentCount()}`);
  },
  updated() {
    this.appendTiming(`after:${this.currentCount()}`);
  },
  destroyed() {
    const btn = document.getElementById("component-hook-push-btn");
    if (btn && this.onPushToClick) {
      btn.removeEventListener("click", this.onPushToClick);
    }
    this.appendTiming("destroyed");
  },
};

const Uploaders = {
  OracleExternal(entries, _onViewError) {
    entries.forEach((entry) => {
      entry.progress(100);
    });
  },
};

const csrfToken = document.querySelector("meta[name='csrf-token']").getAttribute("content");
const liveSocket = new LiveSocket("/live", Socket, {
  longPollFallbackMs: 2500,
  params: { _csrf_token: csrfToken },
  hooks: { OracleHook, ComponentTargetHook },
  uploaders: Uploaders,
});

liveSocket.connect();
window.liveSocket = liveSocket;
