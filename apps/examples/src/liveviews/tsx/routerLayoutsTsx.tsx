import {
  createLiveView,
  createModuleMapRouter,
  ExtractRouteParams,
  LayoutComponent,
  Link,
} from "liveviewjs";
import { normalizeBasePath, withBasePath } from "../../galleryBasePath";

export type TsxDocsParams = ExtractRouteParams<"/router-layouts/:section/:slug">;

export type TsxRouterLayoutsContext = {
  section: string;
  slug: string;
  mode: string;
};

export type TsxRouterLayoutsEvents = { type: "jump-router" };

export const TsxDocsShellLayout: LayoutComponent = ({ children, params, url }) => (
  <div
    id="tsx-router-shell"
    data-layout-section={params?.section ?? "guides"}
    class="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-sm">
    <header class="border-b border-slate-200 bg-slate-100 px-5 py-2.5 text-sm text-slate-700">
      <strong>Section:</strong> <span id="shell-section">{params?.section ?? "guides"}</span>
      {" · "}
      <strong>Mode:</strong>{" "}
      <span id="shell-mode">{url?.searchParams.get("mode") ?? "compact"}</span>
    </header>
    <div class="p-6">{children}</div>
  </div>
);

export function createTsxRouterLayoutsLiveView(basePath: string = "") {
  const normalizedBase = normalizeBasePath(basePath);
  const layoutsPath = withBasePath(
    normalizedBase,
    "/router-layouts/reference/layouts?mode=expanded"
  );
  const quickstartPath = withBasePath(
    normalizedBase,
    "/router-layouts/guides/quickstart?mode=compact"
  );
  const routerPath = withBasePath(normalizedBase, "/router-layouts/reference/router");

  return createLiveView<TsxRouterLayoutsContext, TsxRouterLayoutsEvents, any, TsxDocsParams>({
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
        await socket.pushPatch(routerPath, new URLSearchParams({ mode: "compact" }));
      }
    },
    render(ctx) {
      return (
        <article id="tsx-router-layouts">
          <h1>Typed Routing &amp; Cascading Layouts</h1>
          <p id="route-summary" class="mb-4 font-mono text-sm text-slate-600">
            {ctx.section}/{ctx.slug} ({ctx.mode})
          </p>
          <nav class="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <Link
              id="link-layouts"
              patch={layoutsPath}
              class="font-medium text-brand-dark hover:text-brand hover:underline">
              Reference: Layouts
            </Link>
            <span class="text-slate-300">|</span>
            <Link
              id="link-quickstart"
              patch={quickstartPath}
              class="font-medium text-brand-dark hover:text-brand hover:underline">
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
}

export const tsxRouterLayoutsLiveView = createTsxRouterLayoutsLiveView();

export const tsxRouterLayoutsModuleRouter = createModuleMapRouter(
  {
    "_layout.tsx": { default: TsxDocsShellLayout },
    "[section]/[slug].tsx": { default: tsxRouterLayoutsLiveView },
  },
  { prefix: "/router-layouts" }
);
