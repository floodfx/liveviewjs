import type { HooksOptions } from "liveviewjs";

/**
 * Strongly typed browser hook definitions ready to pass into `new LiveSocket("/live", Socket, { hooks })`.
 */
export const tsxDemoHooks: HooksOptions = {
  TelemetryHook: {
    mounted() {
      let count = 0;
      this.handleEvent<{ note: string }>("server-notify", ({ note }) => {
        const out = document.getElementById("hook-notification");
        if (out) out.textContent = note;
      });

      const onPingClick = () => {
        count += 1;
        this.pushEvent("hook-ping", { count }, (reply) => {
          const replyEl = document.getElementById("hook-reply");
          if (replyEl) {
            replyEl.textContent = `Reply: ${String(reply?.ack ?? "")}`;
          }
        });
      };

      const pingBtn = this.el.querySelector("#hook-ping-btn") as HTMLButtonElement | null;
      this._pingBtn = pingBtn;
      this._onPingClick = onPingClick;
      pingBtn?.addEventListener("click", onPingClick);
    },
    updated() {},
    disconnected() {},
    reconnected() {},
    destroyed() {
      if (this._pingBtn && this._onPingClick) {
        (this._pingBtn as HTMLButtonElement).removeEventListener(
          "click",
          this._onPingClick as EventListener
        );
      }
      this._pingBtn = null;
      this._onPingClick = null;
    },
  },
};
