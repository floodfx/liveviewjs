import { createLiveView, html } from "../server";
import defaultPlugin, {
  compileTsxToLiveView,
  createHotReloadLiveViewProxy,
  liveViewPlugin,
  liveViewVitePlugin,
} from "./index";

describe("liveviewjs/vite plugin, diagnostics, and HMR proxy", () => {
  it("exports liveViewPlugin alias and default export pointing to liveViewVitePlugin", () => {
    expect(liveViewPlugin).toBe(liveViewVitePlugin);
    expect(defaultPlugin).toBe(liveViewVitePlugin);
  });

  it("formats @babel/parser syntax errors with file, line, and column", () => {
    expect(() =>
      compileTsxToLiveView("export const broken = () => <div><span></div>;", "app/routes/broken.tsx")
    ).toThrow(/\[liveviewjs\/vite\] Syntax error in app\/routes\/broken\.tsx:1:\d+/);
  });

  it("transforms TSX files and ignores non-TSX files", () => {
    const plugin = liveViewVitePlugin();
    expect(plugin.transform("export const x = 1;", "app/util.ts")).toBeNull();
    const res = plugin.transform("export const View = () => <p>{1 + 1}</p>;", "app/view.tsx?v=1");
    expect(res).not.toBeNull();
    expect(res!.code).toContain("html`<p>");
  });

  it("dispatches custom liveviewjs:update HMR event, invokes callback, and triggers full reload by default", async () => {
    const reloadedFiles: string[] = [];
    const sentPayloads: Array<{ type: string; event?: string; data?: unknown; path?: string }> = [];

    const plugin = liveViewVitePlugin({
      onLiveViewHotUpdate(file) {
        reloadedFiles.push(file);
      },
    });

    const nonMatch = await plugin.handleHotUpdate({
      file: "/app/styles.css",
      server: { ws: { send: (p) => sentPayloads.push(p) } },
    });
    expect(nonMatch).toBeUndefined();
    expect(reloadedFiles).toEqual([]);

    const matched = await plugin.handleHotUpdate({
      file: "/app/routes/index.tsx?t=123",
      server: { ws: { send: (p) => sentPayloads.push(p) } },
    });
    expect(matched).toEqual([]);
    expect(reloadedFiles).toEqual(["/app/routes/index.tsx"]);
    expect(sentPayloads).toEqual([
      { type: "custom", event: "liveviewjs:update", data: { file: "/app/routes/index.tsx" } },
      { type: "full-reload", path: "*" },
    ]);

    const noReloadPayloads: any[] = [];
    const customOnly = liveViewVitePlugin({ hmrReload: false });
    await customOnly.handleHotUpdate({
      file: "/app/routes/index.tsx",
      server: { ws: { send: (p) => noReloadPayloads.push(p) } },
    });
    expect(noReloadPayloads).toEqual([
      { type: "custom", event: "liveviewjs:update", data: { file: "/app/routes/index.tsx" } },
    ]);
  });

  it("createHotReloadLiveViewProxy delegates lifecycle calls to the latest loaded LiveView", async () => {
    let version = 1;
    const proxy = createHotReloadLiveViewProxy(async () =>
      createLiveView<{ count: number }, { type: "inc" }>({
        mount(socket) {
          socket.assign({ count: version * 10 });
        },
        handleEvent(event, socket) {
          if (event.type === "inc") {
            socket.assign({ count: socket.context.count + version });
          }
        },
        render(ctx) {
          return html`<p>v${version}:${ctx.count}</p>`;
        },
      })
    );

    const assigned: any = {};
    const mockSocket: any = {
      context: assigned,
      assign(patch: any) {
        Object.assign(assigned, patch);
      },
    };
    const mockMeta: any = {
      csrfToken: "csrf",
      url: new URL("http://localhost/"),
      uploads: {},
      streams: {},
      live_component: async () => html``,
    };

    await proxy.mount(mockSocket, {}, { _csrf_token: "csrf", _mounts: 0 });
    expect((await proxy.render(assigned, mockMeta)).toString()).toBe("<p>v1:10</p>");

    // Simulate hot-reload updating module implementation
    version = 2;
    await proxy.handleEvent({ type: "inc" }, mockSocket);
    expect((await proxy.render(assigned, mockMeta)).toString()).toBe("<p>v2:12</p>");
  });
});
