defmodule LiveViewOracleWeb.MessagingPubSubLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "delivers send_self, cross-client PubSub broadcasts, and honors unsubscribe", %{conn: conn} do
    {:ok, view_a, _html} = live(conn, "/scenarios/messaging.pubsub.broadcast")
    {:ok, view_b, _html} = live(conn, "/scenarios/messaging.pubsub.broadcast")

    assert has_element?(view_a, "#subscribed-state", "true")
    assert has_element?(view_a, "#last-message", "none")

    view_a |> element("#send-self") |> render_click()
    assert has_element?(view_a, "#last-message", "self:1")

    view_b |> element("#broadcast-room") |> render_click()
    assert has_element?(view_a, "#last-message", "peer:wave-4-hello")
    assert has_element?(view_a, "#peer-count", "1")

    view_a |> element("#leave-room") |> render_click()
    assert has_element?(view_a, "#subscribed-state", "false")

    view_b |> element("#broadcast-room") |> render_click()
    assert has_element?(view_b, "#peer-count", "2")
    assert has_element?(view_a, "#peer-count", "1")
  end
end
