import {
  createLiveView,
  createModuleMapRouter,
  ExtractRouteParams,
  LayoutComponent,
  Link,
} from "liveviewjs";

export type RoutingParams = ExtractRouteParams<"/scenarios/routing.params.layouts/:section/:slug">;

export type RoutingContext = {
  connection: "connected" | "disconnected";
  section: string;
  slug: string;
  mode: string;
  linkLabel: string;
};

export type RoutingEvents = { type: "server-patch-router" };

export const RoutingScenarioLayout: LayoutComponent = ({ children, params }) => (
  <main id="oracle-root" data-capability-id="routing.typed-params-and-layouts" data-layout="section-shell">
    <header id="layout-banner" data-oracle-state="layoutSection">
      {params?.section ?? ""}
    </header>
    {children}
  </main>
);

export const routingParamsLayoutsLiveView = createLiveView<
  RoutingContext,
  RoutingEvents,
  any,
  RoutingParams
>({
  mount(socket, _session, params) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      section: params.section ?? "",
      slug: params.slug ?? "",
      mode: "compact",
      linkLabel: "Reference Layouts",
    });
  },
  handleParams(url, socket, params) {
    const section = params?.section ?? socket.context.section;
    const slug = params?.slug ?? socket.context.slug;
    const mode = url.searchParams.get("mode") ?? "compact";
    socket.assign({ section, slug, mode });
    socket.pageTitle(`Docs: ${section}/${slug}`);
  },
  async handleEvent(event, socket) {
    if (event.type === "server-patch-router") {
      await socket.pushPatch(
        "/scenarios/routing.params.layouts/reference/router",
        new URLSearchParams({ mode: "compact" })
      );
    }
  },
  render(ctx) {
    return (
      <section id="routing-page">
        <h1>Routing and layouts</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="route-section" data-oracle-state="section">
          {ctx.section}
        </p>
        <p id="route-slug" data-oracle-state="slug">
          {ctx.slug}
        </p>
        <p id="route-mode" data-oracle-state="mode">
          {ctx.mode}
        </p>
        <Link
          id="patch-reference-layouts"
          patch="/scenarios/routing.params.layouts/reference/layouts?mode=expanded"
        >
          <span>{ctx.linkLabel}</span>
        </Link>
        <button id="server-patch-router" type="button" phx-click="server-patch-router">
          Go to Router
        </button>
      </section>
    );
  },
});

export const routingParamsLayoutsRouter = createModuleMapRouter(
  {
    "_layout.tsx": { default: RoutingScenarioLayout },
    "[section]/[slug].tsx": { default: routingParamsLayoutsLiveView },
  },
  { prefix: "/scenarios/routing.params.layouts" }
);
