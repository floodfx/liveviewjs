defmodule LiveViewOracleWeb.FormsDebounceThrottleLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: if(connected?(socket), do: "connected", else: "disconnected"),
       blur_note: "",
       query: "",
       change_count: 0,
       throttle_count: 0,
       submitted: "none"
     )}
  end

  @impl true
  def handle_event("validate", %{"binding" => params}, socket) do
    {:noreply,
     assign(socket,
       blur_note: Map.get(params, "blur_note", ""),
       query: Map.get(params, "query", ""),
       change_count: socket.assigns.change_count + 1
     )}
  end

  @impl true
  def handle_event("submit", %{"binding" => params}, socket) do
    blur_note = Map.get(params, "blur_note", "")
    query = Map.get(params, "query", "")

    {:noreply,
     assign(socket,
       blur_note: blur_note,
       query: query,
       submitted: "#{blur_note}|#{query}"
     )}
  end

  @impl true
  def handle_event("throttle-ping", _params, socket) do
    {:noreply, assign(socket, throttle_count: socket.assigns.throttle_count + 1)}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="forms.validation-and-recovery">
      <h1>Forms debounce and throttle</h1>
      <p id="connection-state">{@connection}</p>
      <p id="blur-note-value" data-oracle-state="blurNote">{@blur_note}</p>
      <p id="query-value" data-oracle-state="query">{@query}</p>
      <p id="change-count" data-oracle-state="changeCount">{@change_count}</p>
      <p id="throttle-count" data-oracle-state="throttleCount">{@throttle_count}</p>
      <p id="submitted-summary" data-oracle-state="submitted">{@submitted}</p>
      <form id="bindings-form" phx-change="validate" phx-submit="submit">
        <label for="blur-note">Blur note</label>
        <input id="blur-note" type="text" name="binding[blur_note]" value={@blur_note} phx-debounce="blur" />
        <label for="timed-query">Timed query</label>
        <input id="timed-query" type="text" name="binding[query]" value={@query} phx-debounce="50" />
        <button id="blur-anchor" type="button">Focus Away</button>
        <button id="submit-bindings" type="submit">Submit Bindings</button>
      </form>
      <button id="throttle-ping" type="button" phx-click="throttle-ping" phx-throttle="2000">Throttled Ping</button>
    </main>
    """
  end
end
