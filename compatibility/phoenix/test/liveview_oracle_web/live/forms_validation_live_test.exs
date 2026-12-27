defmodule LiveViewOracleWeb.FormsValidationLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "validates nested profile fields with unused tracking, recovery, and submit", %{conn: conn} do
    {:ok, view, html} = live(conn, "/scenarios/forms.validation.recovery")

    assert html =~ "Forms validation and recovery"
    assert has_element?(view, "#connection-state", "connected")
    assert has_element?(view, "#form-status", "idle")

    view
    |> element("#profile-form")
    |> render_change(%{
      "profile" => %{"name" => "Alice", "email" => "", "_unused_email" => ""}
    })

    assert has_element?(view, "#form-status", "validated:Alice")
    assert has_element?(view, "#error-name", "")
    assert has_element?(view, "#error-email", "")

    view
    |> element("#profile-form")
    |> render_submit(%{"profile" => %{"name" => "Alice", "email" => ""}})

    assert has_element?(view, "#form-status", "invalid-submit")
    assert has_element?(view, "#error-email", "must be a valid email")

    view
    |> element("#profile-form")
    |> render_submit(%{"profile" => %{"name" => "Alice", "email" => "alice@example.com"}})

    assert has_element?(view, "#form-status", "saved")
    assert has_element?(view, "#saved-summary", "Alice <alice@example.com>")
  end
end
