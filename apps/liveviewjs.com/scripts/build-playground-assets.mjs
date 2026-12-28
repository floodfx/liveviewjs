import { copyFile, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(scriptsDir, "..");
const repoRoot = resolve(siteRoot, "../..");
const examplesRoot = resolve(repoRoot, "apps/examples");
const outDir = resolve(siteRoot, "static/playground");

const requireFromSite = createRequire(resolve(siteRoot, "package.json"));
const requireFromExamples = createRequire(resolve(examplesRoot, "package.json"));

const { build } = requireFromExamples("esbuild");
const esbuildWasmBinary = requireFromSite.resolve("esbuild-wasm/esbuild.wasm");

const nodeFsStubPlugin = {
  name: "playground-browser-node-stubs",
  setup(buildCtx) {
    buildCtx.onResolve({ filter: /^node:fs(\/promises)?$/ }, (args) => ({
      path: args.path,
      namespace: "playground-node-stub",
    }));
    buildCtx.onLoad({ filter: /.*/, namespace: "playground-node-stub" }, () => ({
      contents:
        "export async function readFile() { throw new Error('node:fs is not available in the browser playground'); }\n",
      loader: "js",
    }));
  },
};

const previewHtml = `<!DOCTYPE html>
<html lang="en" data-theme="light">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="csrf-token" content="" />
    <title>LiveViewJS Playground Preview</title>
    <script src="/examples/assets/tailwind.js"></script>
    <style>
      @font-face {
        font-family: "LibreFranklin";
        src: url("/fonts/LibreFranklin-VariableFont_wght.ttf") format("truetype");
        font-weight: 100 900;
        font-style: normal;
        font-display: swap;
      }

      :root {
        --lv-brand: #0cafba;
        --lv-brand-dark: #09909a;
        --pg-bg: #f8fafc;
        --pg-card: #ffffff;
        --pg-text: #0f172a;
        --pg-muted: #475569;
        --pg-border: #e2e8f0;
        --pg-input-bg: #ffffff;
        --pg-btn-bg: #ffffff;
        --pg-btn-hover: #f1f5f9;
      }

      html[data-theme="dark"] {
        --pg-bg: #0b1220;
        --pg-card: #111c30;
        --pg-text: #f1f5f9;
        --pg-muted: #94a3b8;
        --pg-border: #1e293b;
        --pg-input-bg: #0f172a;
        --pg-btn-bg: #17243b;
        --pg-btn-hover: #1e293b;
      }

      *,
      *::before,
      *::after {
        box-sizing: border-box;
      }

      html,
      body {
        margin: 0;
        padding: 0;
        min-height: 100%;
        background: var(--pg-bg);
        color: var(--pg-text);
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        -webkit-font-smoothing: antialiased;
      }

      body {
        padding: 1.25rem;
      }

      h1, h2, h3 {
        font-family: "LibreFranklin", system-ui, -apple-system, sans-serif;
      }

      button {
        cursor: pointer;
      }

      input[type="text"],
      input[type="email"],
      input[type="search"],
      input[type="number"],
      select,
      textarea {
        font-family: inherit;
      }

      html[data-theme="dark"] .pg-card {
        background-color: #111c30 !important;
        border-color: #1e293b !important;
        color: #f1f5f9 !important;
      }

      html[data-theme="dark"] .pg-subtle {
        background-color: #0f172a !important;
        border-color: #1e293b !important;
      }

      html[data-theme="dark"] .pg-text {
        color: #f1f5f9 !important;
      }

      html[data-theme="dark"] .pg-muted {
        color: #94a3b8 !important;
      }

      html[data-theme="dark"] .pg-input {
        background-color: #0f172a !important;
        border-color: #334155 !important;
        color: #f8fafc !important;
      }

      html[data-theme="dark"] .pg-btn {
        background-color: #17243b !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
      }

      html[data-theme="dark"] .pg-btn:hover {
        background-color: #1e293b !important;
        border-color: #0cafba !important;
      }

      html[data-theme="dark"] .pg-row-hover:hover {
        background-color: rgba(30, 41, 59, 0.65) !important;
      }

      html[data-theme="dark"] .pg-divide > :not([hidden]) ~ :not([hidden]) {
        border-color: #1e293b !important;
      }

      /* LiveViewJS Form / Input component default styles */
      .invalid-feedback,
      [phx-feedback-for] {
        display: block;
        margin-top: 0.25rem;
        font-size: 0.75rem;
        font-weight: 500;
        color: #e11d48;
      }

      html[data-theme="dark"] .invalid-feedback,
      html[data-theme="dark"] [phx-feedback-for] {
        color: #fb7185;
      }

      .phx-no-feedback .invalid-feedback,
      .phx-no-feedback[phx-feedback-for] {
        display: none;
      }

      form label {
        display: block;
        margin-bottom: 0.25rem;
        font-size: 0.8125rem;
        font-weight: 600;
        color: var(--pg-text);
      }

      form input:not([type="checkbox"]):not([type="radio"]) {
        display: block;
        width: 100%;
        border-radius: 0.5rem;
        border: 1px solid var(--pg-border);
        background: var(--pg-input-bg);
        color: var(--pg-text);
        padding: 0.5rem 0.75rem;
        font-size: 0.875rem;
        outline: none;
      }

      form input:not([type="checkbox"]):not([type="radio"]):focus {
        border-color: #0cafba;
        box-shadow: 0 0 0 3px rgba(12, 175, 186, 0.2);
      }
    </style>
  </head>
  <body>
    <div id="playground-mount">
      <div style="padding: 1.5rem; font-size: 0.875rem; color: #64748b;">
        Initializing LiveViewJS WASM engine…
      </div>
    </div>
    <script type="module" src="/playground/playground-preview-client.js"></script>
  </body>
</html>
`;

const nodePaths = [
  resolve(siteRoot, "node_modules"),
  resolve(examplesRoot, "node_modules"),
  resolve(repoRoot, "node_modules"),
];

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

await Promise.all([
  copyFile(esbuildWasmBinary, resolve(outDir, "esbuild.wasm")),
  writeFile(resolve(outDir, "preview.html"), previewHtml, "utf8"),
  build({
    entryPoints: [resolve(scriptsDir, "playground/worker.ts")],
    outfile: resolve(outDir, "playground-worker.js"),
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    nodePaths,
    plugins: [nodeFsStubPlugin],
  }),
  build({
    entryPoints: [resolve(scriptsDir, "playground/preview-client.ts")],
    outfile: resolve(outDir, "playground-preview-client.js"),
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    nodePaths,
  }),
]);

const [wasmStat, workerStat, clientStat] = await Promise.all([
  stat(resolve(outDir, "esbuild.wasm")),
  stat(resolve(outDir, "playground-worker.js")),
  stat(resolve(outDir, "playground-preview-client.js")),
]);

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
console.log(
  `Built browser playground assets -> ${outDir} (esbuild.wasm ${kb(wasmStat.size)}, playground-worker.js ${kb(workerStat.size)}, playground-preview-client.js ${kb(clientStat.size)})`
);
