import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { liveViewEsbuildPlugin } from "liveviewjs/vite";
import { renderStaticRoutes } from "liveviewjs/wasm";
import { copyLibreFranklinFonts, loadTsxSourcesMap } from "./build.mjs";

const pkgRoot = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function normalizeBasePath(raw) {
  if (!raw) return "";
  const trimmed = String(raw).trim().replace(/^\/+|\/+$/g, "");
  return trimmed.length > 0 ? `/${trimmed}` : "";
}

function withBasePath(basePath, route) {
  if (!basePath) return route;
  if (route === "/" || route === "") return `${basePath}/`;
  return route.startsWith("/") ? `${basePath}${route}` : `${basePath}/${route}`;
}

const ROUTE_DESCRIPTIONS = {
  "/": "Interactive LiveViewJS examples gallery running 100% in your browser via Web Workers & WASM — 7 flagship showcase apps and 20 pattern demos.",
  "/ui-components":
    "Interactive catalog of 19 copy-into-project LiveViewJS Core UI TSX components styled with Tailwind CSS v4 tokens. Install with npx liveviewjs add --core.",
  "/ai-components":
    "Interactive catalog of 16 copy-into-project LiveViewJS AI & Agent TSX components for chat, tool traces, approvals, plans, and artifacts. Install with npx liveviewjs add --ai.",
  "/showcase/agent-chat":
    "Live streaming AI Agent Chat showcase built with LiveViewJS TSX, tool traces, approvals, and zero client React.",
  "/showcase/presence-room":
    "Multiplayer Presence Arena showcase demonstrating real-time LiveViewJS PubSub and BroadcastChannel synchronization.",
  "/showcase/hacker-news":
    "Live HackerNews feed reader built with LiveViewJS TSX and server-rendered incremental DOM diffs.",
  "/showcase/live-dashboard":
    "Real-time Wikipedia Firehose stream dashboard demonstrating O(1) memory LiveViewJS streams.",
  "/showcase/shop":
    "Interactive Storefront showcase with server-managed shopping cart state in LiveViewJS TSX.",
  "/showcase/sqlite-studio":
    "In-browser SQLite Studio notebook built with LiveViewJS and SQLite WASM.",
  "/showcase/todos":
    "Real-time TodoMVC showcase persisted locally with SQLite WASM and OPFS in LiveViewJS.",
};

function escapeHtmlAttr(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function injectSeoMeta(html, { siteUrl, basePath, route }) {
  if (!siteUrl) return html;
  const fullPath = withBasePath(basePath, route);
  const canonicalUrl = `${siteUrl.replace(/\/+$/, "")}${fullPath}`;
  const ogImageUrl = `${siteUrl.replace(/\/+$/, "")}/img/og-card.png`;
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const pageTitle = (titleMatch?.[1] ?? "LiveViewJS Examples").replace(/\s+/g, " ").trim();
  const description =
    ROUTE_DESCRIPTIONS[route] ??
    `Interactive LiveViewJS ${pageTitle.replace(/\s*·\s*LiveViewJS$/, "")} demo running in your browser via Web Workers & WASM.`;

  const metaTags = [
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:site_name" content="LiveViewJS" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(pageTitle)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImageUrl)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:site" content="@liveviewjs" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(pageTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImageUrl)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<link rel="alternate" type="text/plain" href="/llms.txt" />`,
  ].join("\n        ");

  return html.replace(/<\/title>/i, `</title>\n        ${metaTags}`);
}

export async function buildWasmGallery(options = {}) {
  const basePath = normalizeBasePath(options.basePath ?? process.env.EXAMPLES_BASE_PATH ?? "");
  const siteUrl = options.siteUrl ?? process.env.EXAMPLES_SITE_URL ?? "https://www.liveviewjs.com";
  const outDir = resolve(
    pkgRoot,
    options.outDir ?? process.env.EXAMPLES_WASM_OUT_DIR ?? "dist-wasm"
  );
  const assetsDir = resolve(outDir, "assets");
  const tailwindBrowserBundle = require.resolve("@tailwindcss/browser");
  const sqliteWasmBinary = require.resolve("@sqlite.org/sqlite-wasm/sqlite3.wasm");
  const tsxSources = await loadTsxSourcesMap(pkgRoot);

  await rm(outDir, { recursive: true, force: true });
  await mkdir(assetsDir, { recursive: true });

  const ssgAppOut = resolve(outDir, ".ssg-gallery-app.mjs");

  try {
    await Promise.all([
      copyFile(tailwindBrowserBundle, resolve(assetsDir, "tailwind.js")),
      copyFile(sqliteWasmBinary, resolve(assetsDir, "sqlite3.wasm")),
      copyLibreFranklinFonts(resolve(assetsDir, "fonts"), pkgRoot),
      writeFile(resolve(assetsDir, "demo-theme-v1.css"), "/* demo theme v1 (stale) */\n", "utf8"),
      writeFile(resolve(assetsDir, "demo-theme-v2.css"), "/* demo theme v2 (latest) */\n", "utf8"),
      build({
        entryPoints: [resolve(pkgRoot, "src/client-wasm.ts")],
        outfile: resolve(assetsDir, "client-wasm.js"),
        bundle: true,
        format: "esm",
        platform: "browser",
        target: "es2022",
      }),
      build({
        entryPoints: [resolve(pkgRoot, "src/worker-wasm.ts")],
        outfile: resolve(assetsDir, "worker-wasm.js"),
        bundle: true,
        format: "esm",
        platform: "browser",
        target: "es2022",
        define: {
          __EXAMPLES_BASE_PATH__: JSON.stringify(basePath),
          __TSX_SOURCES__: JSON.stringify(tsxSources),
        },
        plugins: [liveViewEsbuildPlugin()],
      }),
      build({
        entryPoints: [resolve(pkgRoot, "src/galleryApp.ts")],
        outfile: ssgAppOut,
        bundle: true,
        format: "esm",
        platform: "node",
        target: "es2022",
        packages: "external",
        define: {
          __TSX_SOURCES__: JSON.stringify(tsxSources),
        },
        plugins: [liveViewEsbuildPlugin()],
      }),
    ]);

    const { createGalleryHandler, STATIC_PRE_RENDER_ROUTES, WASM_GALLERY_SIGNING_SECRET } =
      await import(`${pathToFileURL(ssgAppOut).href}?t=${Date.now()}`);

    const handler = createGalleryHandler({
      basePath,
      signingSecret: WASM_GALLERY_SIGNING_SECRET,
      clientScript: "/assets/client-wasm.js",
      tailwindScript: "/assets/tailwind.js",
    });

    const pages = await renderStaticRoutes({
      handler,
      routes: STATIC_PRE_RENDER_ROUTES.map((route) => withBasePath(basePath, route)),
    });

    const basePrefixToStrip = basePath ? `${basePath.slice(1)}/` : "";
    for (const page of pages) {
      let relPath = page.relativeHtmlPath;
      if (basePrefixToStrip && relPath.startsWith(basePrefixToStrip)) {
        relPath = relPath.slice(basePrefixToStrip.length);
      }
      const route =
        relPath === "index.html"
          ? "/"
          : `/${relPath.replace(/\/index\.html$/, "").replace(/\.html$/, "")}`;
      const targetPath = resolve(outDir, relPath);
      await mkdir(dirname(targetPath), { recursive: true });
      const htmlWithSeo =
        basePath === "/examples"
          ? injectSeoMeta(page.html, { siteUrl, basePath, route })
          : page.html;
      await writeFile(targetPath, htmlWithSeo, "utf8");
    }

    return { outDir, basePath, pageCount: pages.length };
  } finally {
    await rm(ssgAppOut, { force: true });
  }
}

const isMainEntry =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMainEntry) {
  const result = await buildWasmGallery();
  console.log(
    `Built static WASM Examples Gallery (${result.pageCount} routes, basePath="${result.basePath || "/"}") -> ${result.outDir}`
  );
}
