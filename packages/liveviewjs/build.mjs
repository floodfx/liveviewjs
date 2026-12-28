import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, cp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const pkgRoot = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(pkgRoot, "dist");

const EXTERNAL_PACKAGES = [
  "@babel/parser",
  "@noble/hashes",
  "@noble/hashes/*",
  "cookie",
  "deep-object-diff",
  "esbuild",
  "express",
  "jose",
  "mime-db",
  "nanoid",
  "node:*",
  "qs",
  "redis",
  "vite",
  "ws",
  "zod",
  "buffer",
  "crypto",
  "events",
  "fs",
  "http",
  "https",
  "net",
  "os",
  "path",
  "stream",
  "tls",
  "url",
  "util",
  "zlib",
];

function internalSubpathPlugin(ext) {
  return {
    name: "liveviewjs-internal-subpath",
    setup(ctx) {
      ctx.onResolve({ filter: /^\.\.\/server(\/index)?$/ }, () => ({
        path: `./index.${ext}`,
        external: true,
      }));
      ctx.onResolve({ filter: /^\.\.\/web(\/index)?$/ }, () => ({
        path: `./web.${ext}`,
        external: true,
      }));
      ctx.onResolve({ filter: /^\.\/jsx-runtime$/ }, () => ({
        path: `./jsx-runtime.${ext}`,
        external: true,
      }));
    },
  };
}

const subpaths = [
  { entry: "src/jsx/jsx-runtime.ts", out: "jsx-runtime" },
  { entry: "src/jsx/jsx-dev-runtime.ts", out: "jsx-dev-runtime" },
  { entry: "src/web/index.ts", out: "web" },
  { entry: "src/node/index.ts", out: "node" },
  { entry: "src/bun/index.ts", out: "bun" },
  { entry: "src/workerd/index.ts", out: "workerd" },
  { entry: "src/wasm/index.ts", out: "wasm" },
  { entry: "src/vite/index.ts", out: "vite" },
  { entry: "src/test/index.ts", out: "test" },
];

await rm(distDir, { recursive: true, force: true });

const buildJobs = [];

for (const [format, ext] of [
  ["esm", "mjs"],
  ["cjs", "cjs"],
]) {
  buildJobs.push(
    build({
      entryPoints: [resolve(pkgRoot, "src/index.ts")],
      outfile: resolve(distDir, `index.${ext}`),
      bundle: true,
      format,
      platform: "neutral",
      mainFields: ["module", "main"],
      target: "es2022",
      external: EXTERNAL_PACKAGES,
    })
  );

  for (const sp of subpaths) {
    buildJobs.push(
      build({
        entryPoints: [resolve(pkgRoot, sp.entry)],
        outfile: resolve(distDir, `${sp.out}.${ext}`),
        bundle: true,
        format,
        platform: sp.out === "node" || sp.out === "vite" ? "node" : "neutral",
        mainFields: ["module", "main"],
        target: "es2022",
        external: EXTERNAL_PACKAGES,
        plugins: [internalSubpathPlugin(ext)],
      })
    );
  }
}

await Promise.all(buildJobs);

// Build executable `npx liveviewjs` CLI and copy UI component templates
await build({
  entryPoints: [resolve(pkgRoot, "src/cli/index.ts")],
  outfile: resolve(distDir, "cli.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "es2022",
  external: EXTERNAL_PACKAGES,
  banner: {
    js: "#!/usr/bin/env node",
  },
});
await chmod(resolve(distDir, "cli.mjs"), 0o755);

const uiTemplatesSrc = resolve(pkgRoot, "templates/ui");
if (existsSync(uiTemplatesSrc)) {
  await cp(uiTemplatesSrc, resolve(distDir, "templates/ui"), { recursive: true });
}

const tscBin = resolve(pkgRoot, "../../node_modules/.bin/tsc");
execFileSync(tscBin, ["-p", resolve(pkgRoot, "tsconfig.build.json")], {
  cwd: pkgRoot,
  stdio: "inherit",
});

const rootReadmePath = resolve(pkgRoot, "../../README.md");
const pkgReadmePath = resolve(pkgRoot, "README.md");
if (existsSync(rootReadmePath)) {
  const rootReadme = await readFile(rootReadmePath, "utf8");
  const npmReadme = rootReadme
    .replaceAll(
      "](liveviewjs-logo.png)",
      "](https://raw.githubusercontent.com/floodfx/liveviewjs/main/liveviewjs-logo.png)"
    )
    .replace(
      /\]\(((?:skills|packages|docs|compatibility)\/[^)]+)\)/g,
      "](https://github.com/floodfx/liveviewjs/blob/main/$1)"
    );
  const existing = existsSync(pkgReadmePath) ? await readFile(pkgReadmePath, "utf8") : null;
  if (existing !== npmReadme) {
    await writeFile(pkgReadmePath, npmReadme, "utf8");
  }
}
