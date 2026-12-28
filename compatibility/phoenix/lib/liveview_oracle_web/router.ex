defmodule LiveViewOracleWeb.Router do
  use LiveViewOracleWeb, :router

  pipeline :browser do
    plug :accepts, ["html"]
    plug :fetch_session
    plug :fetch_live_flash
    plug :put_root_layout, html: {LiveViewOracleWeb.Layouts, :root}
    plug :protect_from_forgery
    plug :put_secure_browser_headers
  end

  pipeline :api do
    plug :accepts, ["json"]
  end

  scope "/", LiveViewOracleWeb do
    pipe_through :browser

    live "/scenarios/protocol.lifecycle.basic", ProtocolLifecycleLive
    live "/scenarios/rendering.statics.comprehensions", RenderingStaticsLive
    live "/scenarios/rendering.keyed.moves", RenderingKeyedMovesLive
    live "/scenarios/lifecycle.callbacks.core", LifecycleCallbacksLive
    live "/scenarios/components.stateful.lifecycle", ComponentsStatefulLive
    live "/scenarios/forms.validation.recovery", FormsValidationLive
    live "/scenarios/navigation.patch.redirect", NavigationPatchRedirectLive
    live "/scenarios/navigation.destination", NavigationDestinationLive
    live "/scenarios/navigation.history.popstate", NavigationHistoryPopstateLive
    live "/scenarios/navigation.history.detail", NavigationHistoryDetailLive
    live "/scenarios/collections.streams.lifecycle", CollectionsStreamsLive
    live "/scenarios/async.operations.lifecycle", AsyncOperationsLive
    live "/scenarios/client.js.commands", ClientJsCommandsLive
    live "/scenarios/client.js.navigation", ClientJsNavigationLive
    live "/scenarios/client.js.navigation.dest", ClientJsNavigationDestLive
    live "/scenarios/client.hooks.lifecycle", ClientHooksLive
    live "/scenarios/uploads.lifecycle", UploadsLifecycleLive
    live "/scenarios/messaging.pubsub.broadcast", MessagingPubSubLive
    live "/scenarios/assets.static.tracking", AssetsStaticTrackingLive
    live "/scenarios/routing.params.layouts/:section/:slug", RoutingParamsLayoutsLive
    live "/scenarios/uploads.component.scoped", UploadsComponentScopedLive
    live "/scenarios/client.hooks.push_event_to", ClientHooksPushEventToLive
    live "/scenarios/components.nested.teardown", ComponentsNestedTeardownLive
    live "/scenarios/forms.debounce.throttle", FormsDebounceThrottleLive
  end

  # Other scopes may use custom stacks.
  # scope "/api", LiveViewOracleWeb do
  #   pipe_through :api
  # end
end
