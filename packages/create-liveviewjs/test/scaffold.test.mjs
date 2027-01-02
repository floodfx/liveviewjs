import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(pkgDir, "../..");
const cliPath = join(pkgDir, "dist", "cli.js");
const tscBin = join(repoRoot, "node_modules", ".bin", "tsc");

// Ensure dist exists before running scaffold verification
if (!existsSync(cliPath)) {
  execFileSync("npm", ["run", "dist"], { cwd: pkgDir, stdio: "inherit" });
}

const tempRoot = mkdtempSync(join(tmpdir(), "create-liveviewjs-test-"));

function wireWorkspaceNodeModules(appDir) {
  const nm = join(appDir, "node_modules");
  mkdirSync(nm, { recursive: true });

  // Always point "liveviewjs" directly to the local workspace package
  symlinkSync(join(repoRoot, "packages", "liveviewjs"), join(nm, "liveviewjs"), "dir");

  const searchRoots = [
    join(repoRoot, "apps", "examples", "node_modules"),
    join(repoRoot, "packages", "liveviewjs", "node_modules"),
    join(repoRoot, "node_modules"),
  ];

  for (const root of searchRoots) {
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root)) {
      if (entry.startsWith(".") || entry === "liveviewjs") continue;
      const src = join(root, entry);
      const dest = join(nm, entry);
      if (entry.startsWith("@")) {
        mkdirSync(dest, { recursive: true });
        for (const scoped of readdirSync(src)) {
          const scopedDest = join(dest, scoped);
          if (!existsSync(scopedDest)) {
            symlinkSync(join(src, scoped), scopedDest, "dir");
          }
        }
      } else if (!existsSync(dest)) {
        symlinkSync(src, dest, "dir");
      }
    }
  }
}

try {
  const runtimes = [
    { name: "node", entry: "app/server.ts", bundle: "dist/server.mjs", expectedImport: "liveviewjs/node" },
    { name: "bun", entry: "app/server.ts", bundle: "dist/server.mjs", expectedImport: "liveviewjs/bun" },
    { name: "workerd", entry: "app/worker.ts", bundle: "dist/worker.mjs", expectedImport: "liveviewjs/workerd" },
    { name: "wasm", entry: "app/worker.ts", bundle: "dist/assets/worker.js", expectedImport: "liveviewjs/wasm" },
  ];

  for (const rt of runtimes) {
    const appDir = join(tempRoot, `demo-${rt.name}`);
    execFileSync(process.execPath, [cliPath, appDir, "--runtime", rt.name, "--no-install"], {
      stdio: "pipe",
    });

    // Check expected files including AGENTS.md and dotfiles
    for (const rel of [
      "package.json",
      "tsconfig.json",
      "build.mjs",
      "AGENTS.md",
      ".gitignore",
      ".env",
      "app/handler.ts",
      "app/client.ts",
      "app/routes/_layout.tsx",
      "app/routes/index.tsx",
      "app/routes/about.tsx",
      rt.entry,
    ]) {
      assert.ok(existsSync(join(appDir, rel)), `[${rt.name}] expected file ${rel}`);
    }

    if (rt.name === "workerd") {
      assert.ok(existsSync(join(appDir, "wrangler.toml")), "[workerd] expected wrangler.toml");
    }
    if (rt.name === "wasm") {
      assert.ok(existsSync(join(appDir, "serve.mjs")), "[wasm] expected serve.mjs");
      const clientSource = readFileSync(join(appDir, "app/client.ts"), "utf8");
      assert.ok(clientSource.includes("createWasmSocketTransport"), "[wasm] client uses createWasmSocketTransport");
      assert.ok(clientSource.includes("pagehide"), "[wasm] client tracks pagehide for iOS Safari resume");
      assert.ok(clientSource.includes("pageshow"), "[wasm] client clears pagehide state on pageshow");
      assert.ok(clientSource.includes("visibilitychange"), "[wasm] client reconnects on visibilitychange after pagehide");
    }

    const pkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8"));
    assert.equal(pkg.dependencies.phoenix_live_view, "1.2.18");
    assert.equal(pkg.dependencies.phoenix, "1.8.19");
    assert.equal(pkg.dependencies.phoenix_html, "4.4.0");
    assert.ok(pkg.devDependencies["@types/phoenix"], `[${rt.name}] expected @types/phoenix in devDependencies`);

    if (rt.name === "node") {
      const buildScript = readFileSync(join(appDir, "build.mjs"), "utf8");
      assert.ok(
        buildScript.includes('"redis"'),
        "[node] build.mjs must mark optional peer dep redis as external"
      );
    }

    const agentsMd = readFileSync(join(appDir, "AGENTS.md"), "utf8");
    assert.ok(agentsMd.includes("./node_modules/liveviewjs/AGENTS.md"), "AGENTS.md points to package AGENTS.md");
    assert.ok(agentsMd.includes("useState"), "AGENTS.md includes anti-hallucination guardrail");

    const entrySource = readFileSync(join(appDir, rt.entry), "utf8");
    assert.ok(entrySource.includes(rt.expectedImport), `[${rt.name}] entry imports ${rt.expectedImport}`);

    // Wire workspace node_modules, add all UI components via CLI, and verify tsc --noEmit + node build.mjs
    wireWorkspaceNodeModules(appDir);
    const lvCliPath = join(repoRoot, "packages", "liveviewjs", "dist", "cli.mjs");
    assert.ok(existsSync(lvCliPath), "Expected built packages/liveviewjs/dist/cli.mjs");
    execFileSync(process.execPath, [lvCliPath, "add", "--all"], { cwd: appDir, stdio: "pipe" });
    assert.ok(existsSync(join(appDir, "app/components/ui/button.tsx")), `[${rt.name}] expected copied button.tsx`);
    assert.ok(existsSync(join(appDir, "app/components/ui/theme.css")), `[${rt.name}] expected copied theme.css`);
    assert.ok(existsSync(join(appDir, "app/components/ui/index.ts")), `[${rt.name}] expected copied index.ts`);
    execFileSync(tscBin, ["--noEmit"], { cwd: appDir, stdio: "pipe" });
    execFileSync(process.execPath, ["build.mjs"], { cwd: appDir, stdio: "pipe" });

    if (rt.name === "wasm") {
      assert.ok(existsSync(join(appDir, "dist/index.html")), "[wasm] pre-rendered dist/index.html");
      assert.ok(existsSync(join(appDir, "dist/about/index.html")), "[wasm] pre-rendered dist/about/index.html");
      assert.ok(existsSync(join(appDir, "dist/assets/client.js")), "[wasm] built dist/assets/client.js");
      assert.ok(existsSync(join(appDir, "dist/assets/worker.js")), "[wasm] built dist/assets/worker.js");
      const indexHtml = readFileSync(join(appDir, "dist/index.html"), "utf8");
      assert.ok(indexHtml.includes("data-phx-session"), "[wasm] index.html includes signed data-phx-session");
      const workerJs = readFileSync(join(appDir, "dist/assets/worker.js"), "utf8");
      assert.ok(
        !/["']node:(?:crypto|fs|path|http|https|net|os|stream|buffer|url|util|zlib)["']/.test(workerJs),
        "[wasm] worker.js has zero Node built-in imports"
      );
    } else {
      assert.ok(existsSync(join(appDir, "public/assets/client.js")), `[${rt.name}] built client bundle`);
      assert.ok(existsSync(join(appDir, rt.bundle)), `[${rt.name}] built server bundle ${rt.bundle}`);
    }
    console.log(`Verified create-liveviewjs scaffold (${rt.name}): files, AGENTS.md, tsc --noEmit, and build.mjs`);
  }
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
