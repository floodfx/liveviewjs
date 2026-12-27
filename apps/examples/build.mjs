import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { liveViewEsbuildPlugin } from "liveviewjs/vite";

const pkgRoot = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(pkgRoot, "dist");
const require = createRequire(import.meta.url);
const tailwindBrowserBundle = require.resolve("@tailwindcss/browser");
await mkdir(distDir, { recursive: true });

const external = ["liveviewjs", "liveviewjs/*", "zod", "nanoid", "node-fetch", "ws", "node:*"];
const plugins = [liveViewEsbuildPlugin()];

await Promise.all([
  copyFile(tailwindBrowserBundle, resolve(distDir, "tailwind.js")),
  build({
    entryPoints: [resolve(pkgRoot, "src/rollupEntry.ts")],
    outfile: resolve(distDir, "liveviewjs-examples.mjs"),
    bundle: true,
    format: "esm",
    platform: "node",
    target: "es2022",
    external,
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
    plugins,
  }),
]);
