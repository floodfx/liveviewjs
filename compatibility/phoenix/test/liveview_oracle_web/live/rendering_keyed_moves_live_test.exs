defmodule LiveViewOracleWeb.RenderingKeyedMovesLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "supports keyed comprehension reorder, move+update, insert, delete, clear, and refill", %{conn: conn} do
    {:ok, view, html} = live(conn, "/scenarios/rendering.keyed.moves")

    assert html =~ "connected"
    assert has_element?(view, "#item-count", "3")
    assert has_element?(view, "#item-a .label", "Alpha")

    view |> element("#reverse-items") |> render_click()
    assert has_element?(view, "#step", "reversed")
    assert has_element?(view, "#item-count", "3")

    view |> element("#move-top-update") |> render_click()
    assert has_element?(view, "#step", "moved-top-updated")
    assert has_element?(view, "#item-a .badge", "v2")

    view |> element("#prepend-item") |> render_click()
    assert has_element?(view, "#step", "prepended")
    assert has_element?(view, "#item-count", "4")
    assert has_element?(view, "#item-d .label", "Delta")

    view |> element("#delete-second") |> render_click()
    assert has_element?(view, "#step", "deleted-second")
    assert has_element?(view, "#item-count", "3")
    refute has_element?(view, "#item-a")

    view |> element("#clear-items") |> render_click()
    assert has_element?(view, "#step", "cleared")
    assert has_element?(view, "#item-count", "0")
    refute has_element?(view, "#items li")

    view |> element("#refill-items") |> render_click()
    assert has_element?(view, "#step", "refilled")
    assert has_element?(view, "#item-count", "2")
    assert has_element?(view, "#item-e .label", "Epsilon")
    assert has_element?(view, "#item-f .label", "Zeta")
  end
end
