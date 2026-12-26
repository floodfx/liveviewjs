import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
        path: resolve(repositoryRoot, "packages/core/src/server/index.ts"),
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

await mkdir(resolve(appRoot, "build"), { recursive: true });
await mkdir(resolve(appRoot, "public/assets"), { recursive: true });

await Promise.all([
  build({
    entryPoints: [resolve(appRoot, "src/client.js")],
    outfile: resolve(appRoot, "public/assets/app.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    nodePaths,
  }),
  build({
    entryPoints: [resolve(appRoot, "src/server.ts")],
    outfile: resolve(appRoot, "build/server.cjs"),
    bundle: true,
    format: "cjs",
    platform: "node",
    nodePaths,
    plugins: [liveViewJsSourcePlugin()],
  }),
  build({
    entryPoints: [resolve(appRoot, "src/server-bun.ts")],
    outfile: resolve(appRoot, "build/server-bun.mjs"),
    bundle: true,
    format: "esm",
    platform: "node",
    nodePaths,
    external: ["node:*"],
    plugins: [liveViewJsSourcePlugin(), nodeBuiltinPrefixPlugin()],
  }),
  build({
    entryPoints: [resolve(appRoot, "src/server-deno.ts")],
    outfile: resolve(appRoot, "build/server-deno.mjs"),
    bundle: true,
    format: "esm",
    platform: "node",
    nodePaths,
    external: ["node:*"],
    banner: {
      js: 'import { Buffer as __NodeBuffer } from "node:buffer"; if (typeof globalThis.Buffer === "undefined") { globalThis.Buffer = __NodeBuffer; }',
    },
    plugins: [liveViewJsSourcePlugin(), nodeBuiltinPrefixPlugin()],
  }),
]);
