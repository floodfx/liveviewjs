import {
  createLiveView,
  html,
  LiveTitleOptions,
  LiveViewHtmlPageTemplate,
  LiveViewRouterInput,
  mergeRouters,
  safe,
} from "liveviewjs";
import { assetsStaticTrackingLiveView } from "./assetsStaticTrackingLive";
import { asyncOperationsLiveView } from "./asyncOperationsLive";
import { clientHooksLiveView } from "./clientHooksLive";
import { clientHooksPushEventToLiveView } from "./clientHooksPushEventToLive";
import { clientJsNavigationDestLiveView, clientJsNavigationLiveView } from "./clientJsNavigationLive";
import { componentsNestedTeardownLiveView } from "./componentsNestedTeardownLive";
import { componentsStatefulLiveView } from "./componentsStatefulLive";
import { formsDebounceThrottleLiveView } from "./formsDebounceThrottleLive";
import { formsValidationLiveView } from "./formsValidationLive";
import { jsCommandsLiveView } from "./jsCommandsLive";
import { lifecycleCallbacksLiveView } from "./lifecycleCallbacksLive";
import { messagingPubSubLiveView } from "./messagingPubSubLive";
import {
  navigationHistoryDetailLiveView,
  navigationHistoryPopstateLiveView,
} from "./navigationHistoryPopstateLive";
import { navigationDestinationLiveView, navigationPatchRedirectLiveView } from "./navigationLive";
import { renderingKeyedMovesLiveView } from "./renderingKeyedMovesLive";
import { renderingStaticsLiveView } from "./renderingStaticsLive";
import { routingParamsLayoutsRouter } from "./routingParamsLayoutsLive";
import { streamsLifecycleLiveView } from "./streamsLifecycleLive";
import { uploadsComponentScopedLiveView } from "./uploadsComponentScopedLive";
import { uploadsLifecycleLiveView } from "./uploadsLifecycleLive";

export const LIVEVIEW_VERSION = "1.2.18";
export const signingSecret = "liveviewjs-compatibility-signing-secret";
export const titleOptions: LiveTitleOptions = {
  title: "LiveViewOracle",
  suffix: " · Phoenix Framework",
};

export type LifecycleContext = {
  connection: "connected" | "disconnected";
  count: number;
};

export const lifecycleLiveView = createLiveView<LifecycleContext>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      count: 0,
    });
  },
  handleEvent(event, socket) {
    if (event.type === "increment") {
      socket.assign({ count: socket.context.count + 1 });
    }
  },
  render(context) {
    return html`<main id="oracle-root" data-capability-id="protocol.lifecycle.basic">
  <h1>Protocol lifecycle</h1>
  <p id="connection-state">${context.connection}</p>
  <output id="count">${context.count}</output>
  <button id="increment" type="button" phx-click="increment">Increment</button>
</main>`;
  },
});

export const routes: LiveViewRouterInput = mergeRouters(
  {
    "/scenarios/protocol.lifecycle.basic": lifecycleLiveView,
    "/scenarios/rendering.statics.comprehensions": renderingStaticsLiveView,
    "/scenarios/rendering.keyed.moves": renderingKeyedMovesLiveView,
    "/scenarios/lifecycle.callbacks.core": lifecycleCallbacksLiveView,
    "/scenarios/components.stateful.lifecycle": componentsStatefulLiveView,
    "/scenarios/forms.validation.recovery": formsValidationLiveView,
    "/scenarios/navigation.patch.redirect": navigationPatchRedirectLiveView,
    "/scenarios/navigation.destination": navigationDestinationLiveView,
    "/scenarios/navigation.history.popstate": navigationHistoryPopstateLiveView,
    "/scenarios/navigation.history.detail": navigationHistoryDetailLiveView,
    "/scenarios/collections.streams.lifecycle": streamsLifecycleLiveView,
    "/scenarios/async.operations.lifecycle": asyncOperationsLiveView,
    "/scenarios/client.js.commands": jsCommandsLiveView,
    "/scenarios/client.js.navigation": clientJsNavigationLiveView,
    "/scenarios/client.js.navigation.dest": clientJsNavigationDestLiveView,
    "/scenarios/client.hooks.lifecycle": clientHooksLiveView,
    "/scenarios/uploads.lifecycle": uploadsLifecycleLiveView,
    "/scenarios/messaging.pubsub.broadcast": messagingPubSubLiveView,
    "/scenarios/assets.static.tracking": assetsStaticTrackingLiveView,
    "/scenarios/uploads.component.scoped": uploadsComponentScopedLiveView,
    "/scenarios/client.hooks.push_event_to": clientHooksPushEventToLiveView,
    "/scenarios/components.nested.teardown": componentsNestedTeardownLiveView,
    "/scenarios/forms.debounce.throttle": formsDebounceThrottleLiveView,
  },
  routingParamsLayoutsRouter
);

export const pageTemplate: LiveViewHtmlPageTemplate = (title, csrfToken, liveViewContent) => html`<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="csrf-token" content="${csrfToken}" />
    <title data-default="LiveViewOracle" data-suffix=" · Phoenix Framework">${title.title}${title.suffix ?? ""}</title>
    <script defer phx-track-static type="text/javascript" src="/assets/app.js"></script>
  </head>
  <body>${safe(liveViewContent)}</body>
</html>`;
