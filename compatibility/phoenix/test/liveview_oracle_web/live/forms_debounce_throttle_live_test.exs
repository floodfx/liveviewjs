defmodule LiveViewOracleWeb.FormsDebounceThrottleLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "renders phx-debounce and phx-throttle bindings and handles validate, throttle-ping, and submit", %{
    conn: conn
  } do
    {:ok, view, html} = live(conn, "/scenarios/forms.debounce.throttle")
    assert html =~ "connected"
    assert has_element?(view, "#blur-note[phx-debounce='blur']")
    assert has_element?(view, "#timed-query[phx-debounce='50']")
    assert has_element?(view, "#throttle-ping[phx-throttle='2000']")

    view
    |> form("#bindings-form", binding: %{blur_note: "deferred-note", query: ""})
    |> render_change()

    assert has_element?(view, "#blur-note-value", "deferred-note")
    assert has_element?(view, "#change-count", "1")

    view
    |> form("#bindings-form", binding: %{blur_note: "deferred-note", query: "phoenix"})
    |> render_change()

    assert has_element?(view, "#query-value", "phoenix")
    assert has_element?(view, "#change-count", "2")

    view |> element("#throttle-ping") |> render_click()
    assert has_element?(view, "#throttle-count", "1")

    view
    |> form("#bindings-form", binding: %{blur_note: "deferred-note", query: "phoenix"})
    |> render_submit()

    assert has_element?(view, "#submitted-summary", "deferred-note|phoenix")
  end
end
