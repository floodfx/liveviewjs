defmodule LiveViewOracleWeb.AsyncOperationsLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "supports assign_async ok/failed and start_async/handle_async/cancel_async", %{conn: conn} do
    {:ok, view, html} = live(conn, "/scenarios/async.operations.lifecycle")

    assert html =~ "connected"
    assert has_element?(view, "#greeting-state", "idle")
    assert has_element?(view, "#job-status", "idle")

    view |> element("#load-greeting") |> render_click()
    assert render_async(view) =~ "Hello async"

    view |> element("#start-slow") |> render_click()
    assert has_element?(view, "#job-status", "running")

    view |> element("#cancel-slow") |> render_click()
    assert has_element?(view, "#job-status", "cancelled")

    view |> element("#run-task-ok") |> render_click()
    assert render_async(view) =~ "done:42"

    view |> element("#load-failing") |> render_click()
    assert render_async(view) =~ "Failed: service_unavailable"
  end
end
