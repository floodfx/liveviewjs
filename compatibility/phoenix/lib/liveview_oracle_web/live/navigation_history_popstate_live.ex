defmodule LiveViewOracleWeb.NavigationHistoryPopstateLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       step: "start",
       patch_label: "Patch Step One"
     )}
  end

  @impl true
  def handle_params(params, _uri, socket) do
    step = Map.get(params, "step", "start")
    {:noreply, assign(socket, step: step, page_title: "History: #{step}")}
  end

  @impl true
  def handle_event("server-patch-two", %{}, socket) do
    {:noreply, push_patch(socket, to: "/scenarios/navigation.history.popstate?step=two")}
  end

  @impl true
  def handle_event("navigate-detail", %{}, socket) do
    {:noreply, push_navigate(socket, to: "/scenarios/navigation.history.detail?from=#{socket.assigns.step}")}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="navigation.patch-and-redirect">
      <h1>History popstate</h1>
      <p id="connection-state">{@connection}</p>
      <p id="history-view" data-oracle-state="view">source</p>
      <p id="history-step" data-oracle-state="step">{@step}</p>
      <.link id="patch-step-one" patch="/scenarios/navigation.history.popstate?step=one"><span>{@patch_label}</span></.link>
      <button id="server-patch-two" type="button" phx-click="server-patch-two">Server Patch Two</button>
      <button id="navigate-detail" type="button" phx-click="navigate-detail">Navigate Detail</button>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end

defmodule LiveViewOracleWeb.NavigationHistoryDetailLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       from: "direct"
     )}
  end

  @impl true
  def handle_params(params, _uri, socket) do
    from = Map.get(params, "from", "direct")
    {:noreply, assign(socket, from: from, page_title: "History Detail: #{from}")}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="navigation.patch-and-redirect">
      <h1>History detail</h1>
      <p id="connection-state">{@connection}</p>
      <p id="history-view" data-oracle-state="view">detail</p>
      <p id="history-from" data-oracle-state="from">{@from}</p>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
