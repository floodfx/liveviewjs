import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLiveView, html, LayoutComponent, matchRoute } from "../server";
import {
  createFileSystemRouter,
  createFileSystemRouterAsync,
  scanRouteFiles,
} from "./fileRouter";

describe("Node.js file-system router", () => {
  let tempDir: string;

  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), "liveviewjs-fs-router-"));
    mkdirSync(join(tempDir, "users"), { recursive: true });
    mkdirSync(join(tempDir, "docs"), { recursive: true });
    mkdirSync(join(tempDir, "_private"), { recursive: true });

    writeFileSync(join(tempDir, "_layout.js"), "module.exports = {};");
    writeFileSync(join(tempDir, "index.js"), "module.exports = {};");
    writeFileSync(join(tempDir, "about.test.js"), "module.exports = {};");
    writeFileSync(join(tempDir, "types.d.ts"), "export {};");
    writeFileSync(join(tempDir, "_helper.js"), "module.exports = {};");
    writeFileSync(join(tempDir, "_private", "secret.js"), "module.exports = {};");
    writeFileSync(join(tempDir, "users", "_layout.js"), "module.exports = {};");
    writeFileSync(join(tempDir, "users", "index.js"), "module.exports = {};");
    writeFileSync(join(tempDir, "users", "[id].js"), "module.exports = {};");
    writeFileSync(join(tempDir, "users", "new.js"), "module.exports = {};");
    writeFileSync(join(tempDir, "docs", "[...slug].js"), "module.exports = {};");
  });

  afterAll(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("scanRouteFiles discovers route and _layout files while ignoring tests, .d.ts, and private _ entries", () => {
    const files = scanRouteFiles(tempDir);
    expect(files).toEqual([
      "_layout.js",
      "docs/[...slug].js",
      "index.js",
      "users/_layout.js",
      "users/[id].js",
      "users/index.js",
      "users/new.js",
    ]);
  });

  it("createFileSystemRouter and createFileSystemRouterAsync wire layouts and deterministic route priority", async () => {
    const RootLayout: LayoutComponent = ({ children }) => html`<div class="root">${children}</div>`;
    const UsersLayout: LayoutComponent = ({ children }) => html`<section class="users">${children}</section>`;
    const homeView = createLiveView({ render: () => html`<p>home</p>` });
    const usersIndexView = createLiveView({ render: () => html`<p>users</p>` });
    const userNewView = createLiveView({ render: () => html`<p>new</p>` });
    const userDetailView = createLiveView({ render: () => html`<p>detail</p>` });
    const docsView = createLiveView({ render: () => html`<p>docs</p>` });

    const mockModules: Record<string, unknown> = {
      "_layout.js": { default: RootLayout },
      "index.js": { default: homeView },
      "users/_layout.js": { default: UsersLayout },
      "users/index.js": { default: usersIndexView },
      "users/new.js": { default: userNewView },
      "users/[id].js": { default: userDetailView },
      "docs/[...slug].js": { default: docsView },
    };

    const resolveMock = (pathOrUrl: string) => {
      const normalized = decodeURIComponent(pathOrUrl).replace(/\\/g, "/");
      const sortedKeys = Object.keys(mockModules).sort((a, b) => b.length - a.length);
      for (const key of sortedKeys) {
        if (normalized.endsWith(`/${key}`)) return mockModules[key];
      }
      throw new Error(`Unexpected module load: ${pathOrUrl}`);
    };

    const syncRouter = createFileSystemRouter(tempDir, {
      requireFn: (absPath) => resolveMock(absPath),
    });

    const homeMatch = matchRoute(syncRouter, "/");
    expect(homeMatch?.[0]).toBe(homeView);
    expect(homeMatch?.[1].layouts).toEqual([RootLayout]);

    const newMatch = matchRoute(syncRouter, "/users/new");
    expect(newMatch?.[0]).toBe(userNewView);
    expect(newMatch?.[1].layouts).toEqual([RootLayout, UsersLayout]);

    const idMatch = matchRoute(syncRouter, "/users/42");
    expect(idMatch?.[0]).toBe(userDetailView);
    expect(idMatch?.[1].params).toEqual({ id: "42" });
    expect(idMatch?.[1].layouts).toEqual([RootLayout, UsersLayout]);

    const docsMatch = matchRoute(syncRouter, "/docs/a/b/c");
    expect(docsMatch?.[0]).toBe(docsView);
    expect(docsMatch?.[1].params.slug).toBe("a/b/c");
    expect(docsMatch?.[1].params["*"]).toBe("a/b/c");

    const asyncRouter = await createFileSystemRouterAsync(tempDir, {
      prefix: "/app",
      importFn: async (fileUrl) => resolveMock(fileUrl),
    });
    const prefixed = matchRoute(asyncRouter, "/app/users/7");
    expect(prefixed?.[0]).toBe(userDetailView);
    expect(prefixed?.[1].params).toEqual({ id: "7" });
  });
});
