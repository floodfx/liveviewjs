import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildWasmGallery } from "../../examples/build-wasm.mjs";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(scriptsDir, "..");
const outDir = resolve(siteRoot, "static/examples");

const result = await buildWasmGallery({
  basePath: "/examples",
  outDir,
});

console.log(
  `Bundled static WASM Examples Gallery (${result.pageCount} routes, basePath="${result.basePath}") -> ${result.outDir}`
);
