defmodule LiveViewOracleWeb.AsyncOperationsLive do
  use LiveViewOracleWeb, :live_view

  alias Phoenix.LiveView.AsyncResult

  @impl true
  def mount(_params, _session, socket) do
    connection_state = if connected?(socket), do: "connected", else: "disconnected"

    {:ok,
     assign(socket,
       connection_state: connection_state,
       greeting: AsyncResult.ok("idle"),
       job_status: "idle"
     )}
  end

  @impl true
  def handle_event("load-greeting", _params, socket) do
    {:noreply,
     assign_async(
       socket,
       :greeting,
       fn ->
         Process.sleep(25)
         {:ok, %{greeting: "Hello async"}}
       end,
       reset: true
     )}
  end

  def handle_event("start-slow", _params, socket) do
    socket =
      socket
      |> assign(:job_status, "running")
      |> start_async(:slow_job, fn ->
        Process.sleep(10_000)
        "late"
      end)

    {:noreply, socket}
  end

  def handle_event("cancel-slow", _params, socket) do
    socket =
      socket
      |> cancel_async(:slow_job)
      |> assign(:job_status, "cancelled")

    {:noreply, socket}
  end

  def handle_event("run-task-ok", _params, socket) do
    socket =
      socket
      |> assign(:job_status, "computing")
      |> start_async(:summary_job, fn ->
        Process.sleep(25)
        "42"
      end)

    {:noreply, socket}
  end

  def handle_event("load-failing", _params, socket) do
    {:noreply,
     assign_async(
       socket,
       :greeting,
       fn ->
         Process.sleep(25)
         {:error, "service_unavailable"}
       end,
       reset: true
     )}
  end

  @impl true
  def handle_async(:summary_job, {:ok, value}, socket) do
    {:noreply, assign(socket, :job_status, "done:#{value}")}
  end

  def handle_async(:summary_job, {:exit, _reason}, socket) do
    {:noreply, assign(socket, :job_status, "failed")}
  end

  def handle_async(:slow_job, {:ok, value}, socket) do
    {:noreply, assign(socket, :job_status, "slow:#{value}")}
  end

  def handle_async(:slow_job, {:exit, {:shutdown, :cancel}}, socket) do
    {:noreply, socket}
  end

  def handle_async(:slow_job, {:exit, _reason}, socket) do
    {:noreply, assign(socket, :job_status, "slow-failed")}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="async.operations">
      <h1>Async operations</h1>
      <p id="connection-state">{@connection_state}</p>
      <p id="greeting-state" data-oracle-state="greeting">{cond do
        @greeting.ok? -> @greeting.result
        @greeting.loading -> "Loading greeting..."
        match?({:error, _}, @greeting.failed) -> "Failed: #{elem(@greeting.failed, 1)}"
        true -> ""
      end}</p>
      <p id="job-status" data-oracle-state="jobStatus">{@job_status}</p>
      <button id="load-greeting" type="button" phx-click="load-greeting">Load greeting</button>
      <button id="start-slow" type="button" phx-click="start-slow">Start slow</button>
      <button id="cancel-slow" type="button" phx-click="cancel-slow">Cancel slow</button>
      <button id="run-task-ok" type="button" phx-click="run-task-ok">Run task</button>
      <button id="load-failing" type="button" phx-click="load-failing">Load failing</button>
    </main>
    """
  end
end
