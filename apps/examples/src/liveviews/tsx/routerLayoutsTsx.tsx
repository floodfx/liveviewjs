import {
  createLiveView,
  createModuleMapRouter,
  ExtractRouteParams,
  LayoutComponent,
  Link,
} from "liveviewjs";

export type TsxDocsParams = ExtractRouteParams<"/router-layouts/:section/:slug">;

export type TsxRouterLayoutsContext = {
  section: string;
  slug: string;
  mode: string;
};

export type TsxRouterLayoutsEvents = { type: "jump-router" };

export const TsxDocsShellLayout: LayoutComponent = ({ children, params, url }) => (
  <div id="tsx-router-shell" data-layout-section={params?.section ?? "guides"}>
    <header class="docs-shell-header">
      <strong>Section:</strong> <span id="shell-section">{params?.section ?? "guides"}</span>
      {" · "}
      <strong>Mode:</strong> <span id="shell-mode">{url?.searchParams.get("mode") ?? "compact"}</span>
    </header>
    <div class="docs-shell-body">{children}</div>
  </div>
);

export const tsxRouterLayoutsLiveView = createLiveView<
  TsxRouterLayoutsContext,
  TsxRouterLayoutsEvents,
  any,
  TsxDocsParams
>({
  mount(socket, _session, params) {
    socket.assign({
      section: params.section ?? "guides",
      slug: params.slug ?? "quickstart",
      mode: "compact",
    });
  },
  handleParams(url, socket, params) {
    socket.assign({
      section: params?.section ?? socket.context.section,
      slug: params?.slug ?? socket.context.slug,
      mode: url.searchParams.get("mode") ?? "compact",
    });
  },
  async handleEvent(event, socket) {
    if (event.type === "jump-router") {
      await socket.pushPatch(
        "/router-layouts/reference/router",
        new URLSearchParams({ mode: "compact" })
      );
    }
  },
  render(ctx) {
    return (
      <article id="tsx-router-layouts">
        <h1>Typed Routing &amp; Cascading Layouts</h1>
        <p id="route-summary">
          {ctx.section}/{ctx.slug} ({ctx.mode})
        </p>
        <nav>
          <Link id="link-layouts" patch="/router-layouts/reference/layouts?mode=expanded">
            Reference: Layouts
          </Link>
          {" | "}
          <Link id="link-quickstart" patch="/router-layouts/guides/quickstart?mode=compact">
            Guides: Quickstart
          </Link>
        </nav>
        <button id="jump-router-btn" type="button" phx-click="jump-router">
          Jump to Router Reference
        </button>
      </article>
    );
  },
});

export const tsxRouterLayoutsModuleRouter = createModuleMapRouter(
  {
    "_layout.tsx": { default: TsxDocsShellLayout },
    "[section]/[slug].tsx": { default: tsxRouterLayoutsLiveView },
  },
  { prefix: "/router-layouts" }
);
