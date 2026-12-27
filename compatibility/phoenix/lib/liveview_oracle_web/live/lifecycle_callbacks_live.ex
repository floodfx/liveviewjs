defmodule LiveViewOracleWeb.LifecycleCallbacksLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       tab: Map.get(params, "tab", "default"),
       score: 0,
       info_status: "idle"
     )}
  end

  @impl true
  def handle_params(params, _uri, socket) do
    {:noreply, assign(socket, tab: Map.get(params, "tab", socket.assigns.tab))}
  end

  @impl true
  def handle_event("step", %{"delta" => delta}, socket) do
    next_score = socket.assigns.score + String.to_integer(delta)
    send(self(), {:sync_score, next_score})
    {:noreply, assign(socket, score: next_score)}
  end

  @impl true
  def handle_info({:sync_score, score}, socket) do
    {:noreply, assign(socket, info_status: "synced:#{score}")}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="lifecycle.callbacks.core">
      <h1>Lifecycle callbacks</h1>
      <p id="connection-state">{@connection}</p>
      <p id="active-tab" data-oracle-state="tab">{@tab}</p>
      <output id="score" data-oracle-state="score">{@score}</output>
      <p id="info-status" data-oracle-state="infoStatus">{@info_status}</p>
      <button id="step-plus-two" type="button" phx-click="step" phx-value-delta="2">Step +2</button>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
