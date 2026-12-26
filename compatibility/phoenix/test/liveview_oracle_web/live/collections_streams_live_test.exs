defmodule LiveViewOracleWeb.CollectionsStreamsLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "supports stream mount, prepend, append with limit, update in place, delete by dom id, and reset", %{
    conn: conn
  } do
    {:ok, view, html} = live(conn, "/scenarios/collections.streams.lifecycle")

    assert html =~ "connected"
    assert has_element?(view, "#items-1", "Alpha")
    assert has_element?(view, "#items-2", "Beta")

    view |> element("#prepend-item") |> render_click()
    assert has_element?(view, "#stream-step", "prepended")
    assert has_element?(view, "#items-3", "Gamma")

    view |> element("#append-limited") |> render_click()
    assert has_element?(view, "#stream-step", "appended-limited")
    assert has_element?(view, "#items-4", "Delta")
    refute has_element?(view, "#items-3")

    view |> element("#update-item") |> render_click()
    assert has_element?(view, "#stream-step", "updated")
    assert has_element?(view, "#items-2", "Beta (edited)")

    view |> element("#delete-item") |> render_click()
    assert has_element?(view, "#stream-step", "deleted")
    refute has_element?(view, "#items-1")

    view |> element("#reset-items") |> render_click()
    assert has_element?(view, "#stream-step", "reset")
    assert has_element?(view, "#items-10", "Reset One")
    assert has_element?(view, "#items-11", "Reset Two")
    refute has_element?(view, "#items-2")
    refute has_element?(view, "#items-4")
  end
end
