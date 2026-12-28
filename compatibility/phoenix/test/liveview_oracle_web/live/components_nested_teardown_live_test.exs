defmodule LiveViewOracleWeb.ComponentsNestedTeardownLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "handles nested stateful LiveComponent updates, inner teardown, and full outer+inner teardown", %{
    conn: conn
  } do
    {:ok, view, html} = live(conn, "/scenarios/components.nested.teardown")
    assert html =~ "connected"
    assert has_element?(view, "#outer-clicks", "0")
    assert has_element?(view, "#leaf-clicks", "0")
    assert has_element?(view, "#leaf-parent-clicks", "0")

    view |> element("#bump-outer") |> render_click()
    assert has_element?(view, "#outer-clicks", "1")
    assert has_element?(view, "#leaf-parent-clicks", "1")
    assert has_element?(view, "#leaf-clicks", "0")

    view |> element("#bump-leaf") |> render_click()
    assert has_element?(view, "#leaf-clicks", "1")

    # Teardown inner leaf while outer remains mounted
    view |> element("#toggle-inner") |> render_click()
    assert has_element?(view, "#inner-mounted", "false")
    refute has_element?(view, "#inner-leaf")

    view |> element("#ping-outer") |> render_click()
    assert has_element?(view, "#outer-pings", "1")

    # Remount inner leaf with fresh state
    view |> element("#toggle-inner") |> render_click()
    assert has_element?(view, "#inner-mounted", "true")
    assert has_element?(view, "#leaf-clicks", "0")
    assert has_element?(view, "#leaf-parent-clicks", "1")

    view |> element("#bump-leaf") |> render_click()
    assert has_element?(view, "#leaf-clicks", "1")

    # Teardown both outer and nested inner simultaneously
    view |> element("#toggle-outer") |> render_click()
    assert has_element?(view, "#outer-mounted", "false")
    refute has_element?(view, "#outer-group")
    refute has_element?(view, "#inner-leaf")

    view |> element("#parent-ping") |> render_click()
    assert has_element?(view, "#parent-pings", "1")

    # Remount both with fresh state
    view |> element("#toggle-outer") |> render_click()
    assert has_element?(view, "#outer-mounted", "true")
    assert has_element?(view, "#outer-clicks", "0")
    assert has_element?(view, "#leaf-clicks", "0")
  end
end
