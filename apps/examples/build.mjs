import { copyFile, mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { liveViewEsbuildPlugin } from "liveviewjs/vite";
import { createHighlighter } from "shiki";

const pkgRoot = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(pkgRoot, "dist");
const require = createRequire(import.meta.url);
const tailwindBrowserBundle = require.resolve("@tailwindcss/browser");

export const SHIKI_THEME = "github-dark-default";

export const LIBRE_FRANKLIN_FONTS = [
  "LibreFranklin-VariableFont_wght.ttf",
  "LibreFranklin-Italic-VariableFont_wght.ttf",
];

export async function copyLibreFranklinFonts(targetDir, rootDir = pkgRoot) {
  const sourceFontsDir = resolve(rootDir, "../liveviewjs.com/static/fonts");
  await mkdir(targetDir, { recursive: true });
  await Promise.all(
    LIBRE_FRANKLIN_FONTS.map((fontFile) =>
      copyFile(resolve(sourceFontsDir, fontFile), resolve(targetDir, fontFile))
    )
  );
}

export const TSX_ROUTE_SOURCE_FILES = {
  "/showcase/agent-chat": "showcase/agentChat.tsx",
  "/showcase/presence-room": "showcase/presenceRoom.tsx",
  "/showcase/hacker-news": "showcase/hackerNews.tsx",
  "/showcase/live-dashboard": "showcase/liveDashboard.tsx",
  "/showcase/shop": "showcase/shop.tsx",
  "/showcase/sqlite-studio": "showcase/sqliteStudio.tsx",
  "/showcase/todos": "showcase/todos.tsx",
  "/counter": "tsx/counter.tsx",
  "/checklist": "tsx/checklist.tsx",
  "/volume": "tsx/volume.tsx",
  "/countdown": "tsx/countdown.tsx",
  "/qr-code": "tsx/qrCode.tsx",
  "/autocomplete": "tsx/autocomplete.tsx",
  "/table": "tsx/sortableTable.tsx",
  "/dynamic-form": "tsx/dynamicForm.tsx",
  "/map": "tsx/mapHook.tsx",
  "/components": "tsx/components.tsx",
  "/forms": "tsx/formValidation.tsx",
  "/navigation": "tsx/navigation.tsx",
  "/streams": "tsx/streams.tsx",
  "/async": "tsx/async.tsx",
  "/js-commands": "tsx/jsCommands.tsx",
  "/hooks": "tsx/hooks.tsx",
  "/uploads": "tsx/uploads.tsx",
  "/pubsub": "tsx/pubSub.tsx",
  "/static-tracking": "tsx/staticTracking.tsx",
  "/router-layouts": "tsx/routerLayouts.tsx",
};

export async function loadTsxSourcesMap(rootDir = pkgRoot) {
  const highlighter = await createHighlighter({
    themes: [SHIKI_THEME],
    langs: ["tsx"],
  });
  try {
    const entries = await Promise.all(
      Object.entries(TSX_ROUTE_SOURCE_FILES).map(async ([route, relFile]) => {
        const source = await readFile(resolve(rootDir, "src/liveviews", relFile), "utf8");
        const highlightedHtml = highlighter.codeToHtml(source.trimEnd(), {
          lang: "tsx",
          theme: SHIKI_THEME,
        });
        return [route, { filename: basename(relFile), source, highlightedHtml }];
      })
    );
    return Object.fromEntries(entries);
  } finally {
    highlighter.dispose();
  }
}

const isMainEntry =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMainEntry) {
  await mkdir(distDir, { recursive: true });
  const tsxSources = await loadTsxSourcesMap(pkgRoot);
  const external = ["liveviewjs", "liveviewjs/*", "zod", "nanoid", "node-fetch", "ws", "node:*"];
  const plugins = [liveViewEsbuildPlugin()];
  const define = {
    __TSX_SOURCES__: JSON.stringify(tsxSources),
  };

  await Promise.all([
    copyFile(tailwindBrowserBundle, resolve(distDir, "tailwind.js")),
    copyLibreFranklinFonts(resolve(distDir, "fonts"), pkgRoot),
    build({
      entryPoints: [resolve(pkgRoot, "src/rollupEntry.ts")],
      outfile: resolve(distDir, "liveviewjs-examples.mjs"),
      bundle: true,
      format: "esm",
      platform: "node",
      target: "es2022",
      external,
      define,
      plugins,
    }),
    build({
      entryPoints: [resolve(pkgRoot, "src/rollupEntry.ts")],
      outfile: resolve(distDir, "liveviewjs-examples.cjs"),
      bundle: true,
      format: "cjs",
      platform: "node",
      target: "es2022",
      external,
      define,
      plugins,
    }),
    build({
      entryPoints: [resolve(pkgRoot, "src/client.ts")],
      outfile: resolve(distDir, "client.js"),
      bundle: true,
      format: "esm",
      platform: "browser",
      target: "es2022",
    }),
    build({
      entryPoints: [resolve(pkgRoot, "src/server.ts")],
      outfile: resolve(distDir, "server.mjs"),
      bundle: true,
      format: "esm",
      platform: "node",
      target: "es2022",
      external,
      define,
      plugins,
    }),
  ]);
}
