defmodule LiveViewOracleWeb.RenderingStaticsLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "renders comprehensions, shared badge templates, empty/refill, and conditional details", %{conn: conn} do
    {:ok, view, html} = live(conn, "/scenarios/rendering.statics.comprehensions")

    assert html =~ "connected"
    assert has_element?(view, "#item-count", "2")
    refute has_element?(view, "#details")

    view |> element("#add-item") |> render_click()
    assert has_element?(view, "#item-count", "3")
    assert has_element?(view, "#items li", "gamma")

    view |> element("#clear-items") |> render_click()
    assert has_element?(view, "#item-count", "0")
    refute has_element?(view, "#items li")

    view |> element("#add-item") |> render_click()
    assert has_element?(view, "#item-count", "1")
    assert has_element?(view, "#items li", "gamma")

    view |> element("#toggle-details") |> render_click()
    assert has_element?(view, "#details", "Details: expanded")
  end
end
