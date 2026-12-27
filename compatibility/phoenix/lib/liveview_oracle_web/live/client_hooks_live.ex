defmodule LiveViewOracleWeb.ClientHooksLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    connection_state = if connected?(socket), do: "connected", else: "disconnected"
    {:ok, assign(socket, connection_state: connection_state, ping_count: 0, show_hook: true)}
  end

  @impl true
  def handle_event("hook-ping", %{"count" => count}, socket) do
    {:reply, %{ack: "pong:#{count}"}, assign(socket, :ping_count, count)}
  end

  def handle_event("trigger-server-push", _params, socket) do
    {:noreply, push_event(socket, "server-notify", %{note: "hello"})}
  end

  def handle_event("toggle-hook", _params, socket) do
    {:noreply, assign(socket, :show_hook, !socket.assigns.show_hook)}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="client.hooks">
      <h1>Client hooks</h1>
      <p id="connection-state">{@connection_state}</p>
      <p id="hook-mounted-flag" data-oracle-state="hookMounted">{to_string(@show_hook)}</p>
      <p id="hook-log" phx-update="ignore" data-oracle-state="hookLog"></p>
      <p id="hook-reply" phx-update="ignore" data-oracle-state="hookReply"></p>
      <p id="hook-server-event" phx-update="ignore" data-oracle-state="hookServerEvent"></p>
      <div id="ignored-box" phx-update="ignore" data-oracle-state="ignoredBox"></div>
      <div :if={@show_hook} id="hook-target" phx-hook="OracleHook">
        <span id="ping-count" data-oracle-state="pingCount">{@ping_count}</span>
      </div>
      <button id="hook-push-btn" type="button">Hook ping</button>
      <button id="trigger-server-push" type="button" phx-click="trigger-server-push">Server push</button>
      <button id="toggle-hook" type="button" phx-click="toggle-hook">Toggle hook</button>
    </main>
    """
  end
end
