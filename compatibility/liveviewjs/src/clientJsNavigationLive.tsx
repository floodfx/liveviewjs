import { createLiveView, JS, safe } from "liveviewjs";

const BLOCKING_SCRIPT =
  'if(!window.__oracleBlockingDispatchBound){window.__oracleBlockingDispatchBound=true;window.addEventListener("oracle:blocking-step",function(e){if(e.detail&&typeof e.detail.done==="function"){var el=e.target;el.setAttribute("data-state","blocking-"+e.detail.stage);setTimeout(function(){el.setAttribute("aria-expanded","true");e.detail.done();},25);}});}';

const execTargetCmd = JS.addClass("exec-applied").setAttribute(["data-state", "executed"]);
const runExecJs = JS.exec("data-run-cmd", { to: "#exec-target" });
const blockingDispatchJs = JS.ignoreAttributes(["data-state", "aria-expanded"], { to: "#dispatch-target" })
  .dispatch("oracle:blocking-step", {
    to: "#dispatch-target",
    detail: { stage: "animated" },
    blocking: true,
  })
  .push("server-sync", { value: { step: "after-dispatch" } });
const patchTabJs = JS.patch("/scenarios/client.js.navigation?tab=patched");
const navigateDestJs = JS.navigate("/scenarios/client.js.navigation.dest?via=js", { replace: true });

export type ClientJsNavigationContext = {
  connection: "connected" | "disconnected";
  tab: string;
  syncStatus: string;
  dispatchAttr: string;
};

export type ClientJsNavigationEvents = { type: "server-sync"; step: string };

export const clientJsNavigationLiveView = createLiveView<ClientJsNavigationContext, ClientJsNavigationEvents>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      tab: "initial",
      syncStatus: "idle",
      dispatchAttr: "server-v1",
    });
  },
  handleParams(url, socket) {
    const tab = url.searchParams.get("tab") ?? "initial";
    socket.assign({ tab });
    socket.pageTitle(`JS Nav: ${tab}`);
  },
  handleEvent(event, socket) {
    if (event.type === "server-sync") {
      socket.assign({
        syncStatus: `synced:${event.step}`,
        dispatchAttr: "server-v2",
      });
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="client.js-commands">
        <h1>JS navigation and exec</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="js-nav-tab" data-oracle-state="tab">
          {ctx.tab}
        </p>
        <p id="sync-status" data-oracle-state="syncStatus">
          {ctx.syncStatus}
        </p>
        <div
          id="exec-target"
          class="exec-box"
          data-state="idle"
          data-oracle-inspect="execTarget"
          data-run-cmd={execTargetCmd}>
          Exec target
        </div>
        <div
          id="dispatch-target"
          class="dispatch-box"
          aria-expanded="false"
          data-state={ctx.dispatchAttr}
          data-oracle-inspect="dispatchTarget">
          Dispatch target
        </div>
        <button id="run-exec" type="button" phx-click={runExecJs}>
          Run Exec
        </button>
        <button id="run-blocking-dispatch" type="button" phx-click={blockingDispatchJs}>
          Run Blocking Dispatch
        </button>
        <button id="js-patch-tab" type="button" phx-click={patchTabJs}>
          JS Patch
        </button>
        <button id="js-navigate-dest" type="button" phx-click={navigateDestJs}>
          JS Navigate
        </button>
        <script id="oracle-blocking-dispatch-script">{safe(BLOCKING_SCRIPT)}</script>
      </main>
    );
  },
});

export type ClientJsNavigationDestContext = {
  connection: "connected" | "disconnected";
  via: string;
};

export const clientJsNavigationDestLiveView = createLiveView<ClientJsNavigationDestContext>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      via: "direct",
    });
  },
  handleParams(url, socket) {
    const via = url.searchParams.get("via") ?? "direct";
    socket.assign({ via });
    socket.pageTitle(`JS Nav Dest: ${via}`);
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="client.js-commands">
        <h1>JS navigation destination</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="js-dest-status" data-oracle-state="destination">
          arrived
        </p>
        <p id="js-dest-via" data-oracle-state="via">
          {ctx.via}
        </p>
      </main>
    );
  },
});
