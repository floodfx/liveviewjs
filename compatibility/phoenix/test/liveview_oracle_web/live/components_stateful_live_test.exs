defmodule LiveViewOracleWeb.ComponentsStatefulLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "renders stateful live components, handles targeted events, and updates sibling via parent info", %{
    conn: conn
  } do
    {:ok, view, html} = live(conn, "/scenarios/components.stateful.lifecycle")

    assert html =~ "Stateful and stateless components"
    assert html =~ "Two stateful counter cards"
    assert has_element?(view, "#connection-state", "connected")
    assert has_element?(view, "#clicks-alpha", "0")
    assert has_element?(view, "#clicks-beta", "0")
    assert has_element?(view, "#note-beta", "idle")

    view |> element("#bump-alpha") |> render_click()
    assert has_element?(view, "#clicks-alpha", "1")
    assert has_element?(view, "#clicks-beta", "0")

    view |> element("#notify-alpha") |> render_click()
    assert has_element?(view, "#last-notified", "alpha:1")
    assert has_element?(view, "#note-beta", "synced:alpha:1")
  end
end
