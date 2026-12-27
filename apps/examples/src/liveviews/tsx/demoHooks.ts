import type { HooksOptions } from "liveviewjs";

/**
 * Strongly typed browser hook definitions ready to pass into `new LiveSocket("/live", Socket, { hooks })`.
 */
export const tsxDemoHooks: HooksOptions = {
  TelemetryHook: {
    mounted() {
      this.handleEvent<{ note: string }>("server-notify", ({ note }) => {
        const out = document.getElementById("hook-notification");
        if (out) out.textContent = note;
      });
    },
    updated() {},
    disconnected() {},
    reconnected() {},
    destroyed() {},
  },
};
