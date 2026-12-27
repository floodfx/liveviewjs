import { createLiveViewHandler } from "../../web";
import { TestWsAdaptor } from "../test/wsAdaptor";
import { html, safe } from "../templates";
import { createLiveView } from "./liveView";
import {
  createModuleMapRouter,
  createRoutesRouter,
  defineRoute,
  ExtractRouteParams,
  LayoutComponent,
  matchRoute,
  mergeRouters,
  normalizeFilePathToRoute,
  resolveCascadingLayout,
  sortRoutes,
} from "./router";

const pageTemplate = (_title: { title: string }, csrfToken: string, content: unknown) =>
  html`<html><head><meta name="csrf-token" content="${csrfToken}" /></head><body>${safe(content)}</body></html>`;

describe("typed router, file-path normalization, specificity sorting, and cascading layouts", () => {
  it("normalizes file paths into canonical route patterns", () => {
    expect(normalizeFilePathToRoute("index.tsx")).toBe("/");
    expect(normalizeFilePathToRoute("./index.ts")).toBe("/");
    expect(normalizeFilePathToRoute("about.tsx")).toBe("/about");
    expect(normalizeFilePathToRoute("users/index.tsx")).toBe("/users");
    expect(normalizeFilePathToRoute("users/[id].tsx")).toBe("/users/:id");
    expect(normalizeFilePathToRoute("orgs/[orgId]/members/[memberId].tsx")).toBe("/orgs/:orgId/members/:memberId");
    expect(normalizeFilePathToRoute("docs/[...slug].tsx")).toBe("/docs/*");
  });

  it("sorts routes deterministically: static > :param > *", () => {
    const unsorted = [
      "/*",
      "/users/*",
      "/users/:id",
      "/users/new",
      "/:section/:slug",
      "/users/:id/settings",
      "/about",
    ];
    const sorted = sortRoutes(unsorted);
    expect(sorted.indexOf("/users/new")).toBeLessThan(sorted.indexOf("/users/:id"));
    expect(sorted.indexOf("/users/:id")).toBeLessThan(sorted.indexOf("/users/*"));
    expect(sorted.indexOf("/users/:id")).toBeLessThan(sorted.indexOf("/:section/:slug"));
    expect(sorted.indexOf("/users/*")).toBeLessThan(sorted.indexOf("/*"));
  });

  it("infers typed ExtractRouteParams with defineRoute and matches params + wildcards", () => {
    type UserParams = ExtractRouteParams<"/orgs/:orgId/members/:memberId">;
    const checkTypedParams: UserParams = { orgId: "acme", memberId: "42" };
    expect(checkTypedParams).toEqual({ orgId: "acme", memberId: "42" });

    type DocsParams = ExtractRouteParams<"/docs/[...slug]">;
    const checkDocs: DocsParams = { slug: "a/b" };
    expect(checkDocs.slug).toBe("a/b");

    const memberView = createLiveView<{ orgId: string; memberId: string }, any, any, UserParams>({
      mount(socket, _session, params) {
        socket.assign({ orgId: params.orgId, memberId: params.memberId });
      },
      render(ctx) {
        return <p>{ctx.orgId}/{ctx.memberId}</p>;
      },
    });

    const docsView = createLiveView({
      render: () => <p>docs</p>,
    });

    const router = createRoutesRouter([
      defineRoute("/docs/[...slug]", docsView),
      defineRoute("/orgs/:orgId/members/:memberId", memberView),
    ]);

    const memberMatch = matchRoute(router, "/orgs/acme/members/99");
    expect(memberMatch?.[1].params).toEqual({ orgId: "acme", memberId: "99" });

    const docsMatch = matchRoute(router, "/docs/guides/routing/layouts");
    expect(docsMatch?.[1].params["*"]).toBe("guides/routing/layouts");
    expect(docsMatch?.[1].params.slug).toBe("guides/routing/layouts");
  });

  it("resolves cascading layouts and respects view-level opt-out (layout: false)", () => {
    const RootLayout: LayoutComponent = ({ children }) => <div data-layout="root">{children}</div>;
    const SectionLayout: LayoutComponent = ({ children }) => <section data-layout="section">{children}</section>;
    const LocalLayout: LayoutComponent = ({ children }) => <article data-layout="local">{children}</article>;

    expect(resolveCascadingLayout([RootLayout, SectionLayout])).toEqual([RootLayout, SectionLayout]);
    expect(resolveCascadingLayout([RootLayout, SectionLayout], LocalLayout)).toEqual([
      RootLayout,
      SectionLayout,
      LocalLayout,
    ]);
    expect(resolveCascadingLayout([RootLayout, SectionLayout], false)).toEqual([]);
  });

  it("discovers cascading layouts via createModuleMapRouter, skips private/test files, and applies layouts in HTTP + WS", async () => {
    const RootLayout: LayoutComponent = ({ children, params }) => (
      <div id="root-layout" data-root-section={params?.section ?? "none"}>
        {children}
      </div>
    );
    const SectionLayout: LayoutComponent = ({ children, url }) => (
      <section id="section-layout" data-mode={url?.searchParams.get("mode") ?? "default"}>
        {children}
      </section>
    );

    const docView = createLiveView<{ section: string; slug: string; mode: string }>({
      mount(socket, _session, params) {
        socket.assign({
          section: String(params.section ?? ""),
          slug: String(params.slug ?? ""),
          mode: "compact",
        });
      },
      handleParams(url, socket, params) {
        socket.assign({
          section: params?.section ? String(params.section) : socket.context.section,
          slug: params?.slug ? String(params.slug) : socket.context.slug,
          mode: url.searchParams.get("mode") ?? "compact",
        });
      },
      render(ctx) {
        return (
          <article id="doc-page">
            {ctx.section}:{ctx.slug}:{ctx.mode}
          </article>
        );
      },
    });

    const bareView = createLiveView({
      layout: false,
      render: () => <main id="bare-page">no-layout</main>,
    });

    const router = createModuleMapRouter({
      "_layout.tsx": { default: RootLayout },
      "_helper.ts": { default: bareView },
      "ignored.test.tsx": { default: bareView },
      "types.d.ts": { default: bareView },
      "bare.tsx": { default: bareView },
      "docs/_layout.tsx": { default: SectionLayout },
      "docs/[section]/[slug].tsx": { default: docView },
      "docs/new.tsx": { default: createLiveView({ render: () => <p>static-new</p> }) },
    });

    // Ignored files must not be registered
    expect(matchRoute(router, "/_helper")).toBeUndefined();
    expect(matchRoute(router, "/ignored.test")).toBeUndefined();
    expect(matchRoute(router, "/types.d")).toBeUndefined();

    // Static beats dynamic
    const staticMatch = matchRoute(router, "/docs/new");
    expect(staticMatch?.[1].pattern).toBe("/docs/new");

    const merged = mergeRouters(router, {
      "/legacy": createLiveView({ render: () => <p>legacy</p> }),
    });
    expect(matchRoute(merged, "/legacy")).toBeDefined();

    const handler = createLiveViewHandler({
      router: merged,
      htmlPageTemplate: pageTemplate,
      signingSecret: "router-layout-secret",
    });

    // Disconnected SSR applies RootLayout -> SectionLayout -> docView
    const res = await handler.fetch(new Request("http://localhost/docs/guides/quickstart?mode=compact"));
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('id="root-layout"');
    expect(body).toContain('data-root-section="guides"');
    expect(body).toContain('id="section-layout"');
    expect(body).toContain('data-mode="compact"');
    expect(body).toContain("guides:quickstart:compact");

    // Opt-out view skips RootLayout
    const bareRes = await handler.fetch(new Request("http://localhost/bare"));
    const bareBody = await bareRes.text();
    expect(bareBody).toContain('id="bare-page"');
    expect(bareBody).not.toContain('id="root-layout"');

    // Connected WebSocket phx_join + live_patch updates both layout and page params
    const sent: string[] = [];
    const ws = new TestWsAdaptor((m) => sent.push(m));
    handler.createWsHandler(ws);

    const sessionToken = await handler.serDe.serialize({ _csrf_token: "csrf-1" });
    await ws.sendIncomingMsg(
      JSON.stringify([
        "1",
        "1",
        "lv:phx-router",
        "phx_join",
        {
          url: "http://localhost/docs/guides/quickstart?mode=compact",
          params: { _csrf_token: "csrf-1", _mounts: 0 },
          session: sessionToken,
        },
      ])
    );

    expect(sent[0]).toContain("root-layout");
    expect(sent[0]).toContain("section-layout");
    expect(sent[0]).toContain("guides");
    expect(sent[0]).toContain("quickstart");

    await ws.sendIncomingMsg(
      JSON.stringify([
        "1",
        "2",
        "lv:phx-router",
        "live_patch",
        {
          url: "http://localhost/docs/reference/layouts?mode=expanded",
        },
      ])
    );

    const patchReply = sent[1];
    expect(patchReply).toContain("reference");
    expect(patchReply).toContain("layouts");
    expect(patchReply).toContain("expanded");
  });
});
