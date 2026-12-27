import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const appRoot = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(appRoot, "../..");
const nodePaths = [resolve(appRoot, "node_modules")];

const NODE_BUILTINS = new Set([
  "assert",
  "buffer",
  "crypto",
  "events",
  "fs",
  "http",
  "https",
  "net",
  "os",
  "path",
  "process",
  "stream",
  "string_decoder",
  "timers",
  "tls",
  "tty",
  "url",
  "util",
  "zlib",
]);

function liveViewJsSourcePlugin() {
  return {
    name: "liveviewjs-source",
    setup(context) {
      context.onResolve({ filter: /^liveviewjs$/ }, () => ({
        path: resolve(repositoryRoot, "packages/liveviewjs/src/index.ts"),
      }));
      context.onResolve({ filter: /^liveviewjs\/node$/ }, () => ({
        path: resolve(repositoryRoot, "packages/liveviewjs/src/node/index.ts"),
      }));
      context.onResolve({ filter: /^liveviewjs\/web$/ }, () => ({
        path: resolve(repositoryRoot, "packages/liveviewjs/src/web/index.ts"),
      }));
      context.onResolve({ filter: /^liveviewjs\/bun$/ }, () => ({
        path: resolve(repositoryRoot, "packages/liveviewjs/src/bun/index.ts"),
      }));
      context.onResolve({ filter: /^liveviewjs\/workerd$/ }, () => ({
        path: resolve(repositoryRoot, "packages/liveviewjs/src/workerd/index.ts"),
      }));
      context.onResolve({ filter: /^liveviewjs\/wasm$/ }, () => ({
        path: resolve(repositoryRoot, "packages/liveviewjs/src/wasm/index.ts"),
      }));
      context.onResolve({ filter: /^liveviewjs\/jsx-runtime$/ }, () => ({
        path: resolve(repositoryRoot, "packages/liveviewjs/src/jsx/jsx-runtime.ts"),
      }));
      context.onResolve({ filter: /^liveviewjs\/jsx-dev-runtime$/ }, () => ({
        path: resolve(repositoryRoot, "packages/liveviewjs/src/jsx/jsx-dev-runtime.ts"),
      }));
    },
  };
}

function nodeBuiltinPrefixPlugin() {
  return {
    name: "node-builtin-prefix",
    setup(context) {
      context.onResolve({ filter: /^[a-z_]+$/ }, (args) => {
        if (NODE_BUILTINS.has(args.path)) {
          return { path: `node:${args.path}`, external: true };
        }
        return null;
      });
    },
  };
}

function workerdUtilInspectPlugin() {
  return {
    name: "workerd-util-inspect",
    setup(context) {
      context.onLoad({ filter: /object-inspect[\\/]util\.inspect\.js$/ }, () => ({
        contents: "module.exports = __nodeUtilInspect;",
        loader: "js",
      }));
    },
  };
}

await mkdir(resolve(appRoot, "build"), { recursive: true });
await mkdir(resolve(appRoot, "public/assets"), { recursive: true });
await writeFile(resolve(appRoot, "public/assets/oracle-track-v1.css"), "/* v1 */\n", "utf8");
await writeFile(resolve(appRoot, "public/assets/oracle-track-v2.css"), "/* v2 */\n", "utf8");

// Compile liveViewEsbuildPlugin directly from packages/liveviewjs/src/vite/index.ts
// so compatibility/liveviewjs builds hermetically even without root npm run dist.
const vitePluginOut = resolve(appRoot, "build/vite-plugin.mjs");
await build({
  entryPoints: [resolve(repositoryRoot, "packages/liveviewjs/src/vite/index.ts")],
  outfile: vitePluginOut,
  bundle: true,
  format: "esm",
  platform: "node",
  external: ["@babel/parser", "node:*"],
  nodePaths,
});
const { liveViewEsbuildPlugin } = await import(pathToFileURL(vitePluginOut).href);

// Build the browser client first so Bun and workerd targets can embed it without filesystem access.
const appJsPath = resolve(appRoot, "public/assets/app.js");
await build({
  entryPoints: [resolve(appRoot, "src/client.js")],
  outfile: appJsPath,
  bundle: true,
  format: "esm",
  platform: "browser",
  nodePaths,
});
const embeddedAppJs = await readFile(appJsPath, "utf8");

await Promise.all([
  build({
    entryPoints: [resolve(appRoot, "src/server.ts")],
    outfile: resolve(appRoot, "build/server.cjs"),
    bundle: true,
    format: "cjs",
    platform: "node",
    external: ["redis"],
    nodePaths,
    plugins: [liveViewEsbuildPlugin(), liveViewJsSourcePlugin()],
  }),
  build({
    entryPoints: [resolve(appRoot, "src/server-bun.ts")],
    outfile: resolve(appRoot, "build/server-bun.mjs"),
    bundle: true,
    format: "esm",
    platform: "node",
    nodePaths,
    external: ["node:*"],
    define: {
      __EMBEDDED_APP_JS__: JSON.stringify(embeddedAppJs),
    },
    plugins: [liveViewEsbuildPlugin(), liveViewJsSourcePlugin(), nodeBuiltinPrefixPlugin()],
  }),
  build({
    entryPoints: [resolve(appRoot, "src/server-workerd.ts")],
    outfile: resolve(appRoot, "build/server-workerd.mjs"),
    bundle: true,
    format: "esm",
    platform: "node",
    nodePaths,
    external: ["node:*"],
    define: {
      __EMBEDDED_APP_JS__: JSON.stringify(embeddedAppJs),
    },
    banner: {
      js: 'import { Buffer as __NodeBuffer } from "node:buffer"; import { inspect as __nodeUtilInspect } from "node:util"; if (typeof globalThis.Buffer === "undefined") { globalThis.Buffer = __NodeBuffer; }',
    },
    plugins: [liveViewEsbuildPlugin(), liveViewJsSourcePlugin(), workerdUtilInspectPlugin(), nodeBuiltinPrefixPlugin()],
  }),
  copyFile(resolve(appRoot, "workerd.capnp"), resolve(appRoot, "build/workerd.capnp")),
]);
