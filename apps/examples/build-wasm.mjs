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

export async function buildWasmGallery(options = {}) {
  const basePath = normalizeBasePath(options.basePath ?? process.env.EXAMPLES_BASE_PATH ?? "");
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
      const targetPath = resolve(outDir, relPath);
      await mkdir(dirname(targetPath), { recursive: true });
      await writeFile(targetPath, page.html, "utf8");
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
