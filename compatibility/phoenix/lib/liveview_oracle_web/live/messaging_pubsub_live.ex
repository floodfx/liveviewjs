defmodule LiveViewOracleWeb.MessagingPubSubLive do
  use LiveViewOracleWeb, :live_view

  @topic "oracle:pubsub:lobby"

  @impl true
  def mount(_params, _session, socket) do
    subscribed =
      if connected?(socket) do
        Phoenix.PubSub.subscribe(LiveViewOracle.PubSub, @topic)
        true
      else
        false
      end

    {:ok,
     assign(socket,
       connection: connection_state(socket),
       subscribed: subscribed,
       last_message: "none",
       self_count: 0,
       peer_count: 0
     )}
  end

  @impl true
  def handle_event("send-self", _params, socket) do
    next = socket.assigns.self_count + 1
    send(self(), {:self_ping, next})
    {:noreply, socket}
  end

  @impl true
  def handle_event("broadcast-room", _params, socket) do
    Phoenix.PubSub.broadcast(
      LiveViewOracle.PubSub,
      @topic,
      {:room_broadcast, "wave-4-hello"}
    )

    {:noreply, socket}
  end

  @impl true
  def handle_event("leave-room", _params, socket) do
    Phoenix.PubSub.unsubscribe(LiveViewOracle.PubSub, @topic)
    {:noreply, assign(socket, subscribed: false)}
  end

  @impl true
  def handle_info({:self_ping, count}, socket) do
    {:noreply, assign(socket, self_count: count, last_message: "self:#{count}")}
  end

  @impl true
  def handle_info({:room_broadcast, text}, socket) do
    {:noreply,
     assign(socket,
       peer_count: socket.assigns.peer_count + 1,
       last_message: "peer:#{text}"
     )}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="messaging.pubsub">
      <h1>PubSub messaging</h1>
      <p id="connection-state">{@connection}</p>
      <p id="subscribed-state" data-oracle-state="subscribed">{to_string(@subscribed)}</p>
      <p id="last-message" data-oracle-state="lastMessage">{@last_message}</p>
      <p id="self-count" data-oracle-state="selfCount">{@self_count}</p>
      <p id="peer-count" data-oracle-state="peerCount">{@peer_count}</p>
      <button id="send-self" type="button" phx-click="send-self">Send Self</button>
      <button id="broadcast-room" type="button" phx-click="broadcast-room">Broadcast Room</button>
      <button id="leave-room" type="button" phx-click="leave-room">Leave Room</button>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
