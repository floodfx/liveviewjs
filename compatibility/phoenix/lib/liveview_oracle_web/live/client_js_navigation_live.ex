defmodule LiveViewOracleWeb.ClientJsNavigationLive do
  use LiveViewOracleWeb, :live_view

  alias Phoenix.LiveView.JS

  @blocking_script String.trim("""
  if(!window.__oracleBlockingDispatchBound){window.__oracleBlockingDispatchBound=true;window.addEventListener("oracle:blocking-step",function(e){if(e.detail&&typeof e.detail.done==="function"){var el=e.target;el.setAttribute("data-state","blocking-"+e.detail.stage);setTimeout(function(){el.setAttribute("aria-expanded","true");e.detail.done();},25);}});}
  """)

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       tab: "initial",
       sync_status: "idle",
       dispatch_attr: "server-v1",
       blocking_script: @blocking_script
     )}
  end

  @impl true
  def handle_params(params, _uri, socket) do
    tab = Map.get(params, "tab", "initial")
    {:noreply, assign(socket, tab: tab, page_title: "JS Nav: #{tab}")}
  end

  @impl true
  def handle_event("server-sync", %{"step" => step}, socket) do
    {:noreply,
     assign(socket,
       sync_status: "synced:#{step}",
       dispatch_attr: "server-v2"
     )}
  end

  defp exec_target_cmd do
    JS.add_class("exec-applied")
    |> JS.set_attribute({"data-state", "executed"})
  end

  defp run_exec_js do
    JS.exec("data-run-cmd", to: "#exec-target")
  end

  defp blocking_dispatch_js do
    JS.ignore_attributes(["data-state", "aria-expanded"], to: "#dispatch-target")
    |> JS.dispatch("oracle:blocking-step",
      to: "#dispatch-target",
      detail: %{stage: "animated"},
      blocking: true
    )
    |> JS.push("server-sync", value: %{step: "after-dispatch"})
  end

  defp patch_tab_js do
    JS.patch("/scenarios/client.js.navigation?tab=patched")
  end

  defp navigate_dest_js do
    JS.navigate("/scenarios/client.js.navigation.dest?via=js", replace: true)
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="client.js-commands">
      <h1>JS navigation and exec</h1>
      <p id="connection-state">{@connection}</p>
      <p id="js-nav-tab" data-oracle-state="tab">{@tab}</p>
      <p id="sync-status" data-oracle-state="syncStatus">{@sync_status}</p>
      <div
        id="exec-target"
        class="exec-box"
        data-state="idle"
        data-oracle-inspect="execTarget"
        data-run-cmd={exec_target_cmd()}
      >Exec target</div>
      <div
        id="dispatch-target"
        class="dispatch-box"
        aria-expanded="false"
        data-state={@dispatch_attr}
        data-oracle-inspect="dispatchTarget"
      >Dispatch target</div>
      <button id="run-exec" type="button" phx-click={run_exec_js()}>Run Exec</button>
      <button id="run-blocking-dispatch" type="button" phx-click={blocking_dispatch_js()}>Run Blocking Dispatch</button>
      <button id="js-patch-tab" type="button" phx-click={patch_tab_js()}>JS Patch</button>
      <button id="js-navigate-dest" type="button" phx-click={navigate_dest_js()}>JS Navigate</button>
      <script id="oracle-blocking-dispatch-script"><%= Phoenix.HTML.raw(@blocking_script) %></script>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end

defmodule LiveViewOracleWeb.ClientJsNavigationDestLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       via: "direct"
     )}
  end

  @impl true
  def handle_params(params, _uri, socket) do
    via = Map.get(params, "via", "direct")
    {:noreply, assign(socket, via: via, page_title: "JS Nav Dest: #{via}")}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="client.js-commands">
      <h1>JS navigation destination</h1>
      <p id="connection-state">{@connection}</p>
      <p id="js-dest-status" data-oracle-state="destination">arrived</p>
      <p id="js-dest-via" data-oracle-state="via">{@via}</p>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
