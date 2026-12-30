#!/usr/bin/env node

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const liveviewjsPkgDir = resolve(repoRoot, "packages/liveviewjs");
const createLiveviewjsPkgDir = resolve(repoRoot, "packages/create-liveviewjs");
const tscBin = resolve(repoRoot, "node_modules/.bin/tsc");

const SUBPATH_CHECKS = [
  {
    specifier: "liveviewjs",
    exports: [
      "createLiveView",
      "BaseLiveView",
      "createLiveComponent",
      "html",
      "JS",
      "WsHandler",
      "LiveStream",
      "AsyncResult",
      "Form",
      "Link",
      "SingleProcessPubSub",
      "BroadcastChannelPubSub",
      "matchRoute",
      "defineHooks",
    ],
  },
  {
    specifier: "liveviewjs/jsx-runtime",
    exports: ["jsx", "jsxs", "Fragment"],
  },
  {
    specifier: "liveviewjs/jsx-dev-runtime",
    exports: ["jsxDEV", "Fragment"],
  },
  {
    specifier: "liveviewjs/web",
    exports: [
      "createLiveViewHandler",
      "WebLiveViewHandler",
      "WebHmacSerDe",
      "isOriginAllowed",
      "MemorySessionStore",
    ],
  },
  {
    specifier: "liveviewjs/node",
    exports: [
      "serveNode",
      "NodeExpressLiveViewServer",
      "NodeWsAdaptor",
      "NodeFileSystemAdaptor",
      "NodeJwtSerDe",
      "RedisPubSub",
      "createFileSystemRouter",
      "createFileSystemRouterAsync",
    ],
  },
  {
    specifier: "liveviewjs/bun",
    exports: ["serveBun", "BunWebSocketAdaptor"],
  },
  {
    specifier: "liveviewjs/workerd",
    exports: [
      "createWorkerdHandler",
      "createWorkerdDurableObjectClass",
      "routeWorkerdToDurableObject",
      "WorkerdWebSocketAdaptor",
    ],
  },
  {
    specifier: "liveviewjs/vite",
    exports: [
      "liveViewVitePlugin",
      "liveViewPlugin",
      "liveViewEsbuildPlugin",
      "compileTsxToLiveView",
      "createHotReloadLiveViewProxy",
    ],
  },
  {
    specifier: "liveviewjs/wasm",
    exports: [
      "createWasmWorkerHost",
      "createWasmSocketTransport",
      "renderStaticRoutes",
      "WasmMessagePortAdaptor",
      "BroadcastChannelPubSub",
    ],
  },
  {
    specifier: "liveviewjs/test",
    exports: [
      "mountTestLiveView",
      "parseHtml",
      "querySelector",
      "querySelectorAll",
      "decodeHtmlEntities",
    ],
  },
];

function ensureBuiltDist() {
  const required = [
    join(liveviewjsPkgDir, "dist", "index.mjs"),
    join(liveviewjsPkgDir, "dist", "index.cjs"),
    join(liveviewjsPkgDir, "dist", "types", "index.d.ts"),
    join(createLiveviewjsPkgDir, "dist", "cli.js"),
  ];
  for (const path of required) {
    assert.ok(
      existsSync(path),
      `Missing build artifact ${path}. Run "npm run dist" before running scripts/verify-pack.mjs.`,
    );
  }
  assert.ok(existsSync(tscBin), `Missing TypeScript compiler at ${tscBin}. Run "npm ci" first.`);
}

function packPackage(pkgDir, packDir, prefix) {
  const before = new Set(readdirSync(packDir));
  execFileSync("npm", ["pack", "--pack-destination", packDir], {
    cwd: pkgDir,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const created = readdirSync(packDir).filter(
    (entry) => !before.has(entry) && entry.startsWith(`${prefix}-`) && entry.endsWith(".tgz"),
  );
  assert.equal(created.length, 1, `Expected one tarball for ${prefix} in ${packDir}, found: ${created.join(", ")}`);
  return join(packDir, created[0]);
}

function buildEsmCheckSource() {
  return `import assert from "node:assert/strict";

const checks = ${JSON.stringify(SUBPATH_CHECKS, null, 2)};

for (const { specifier, exports: expectedExports } of checks) {
  const mod = await import(specifier);
  for (const name of expectedExports) {
    assert.notEqual(
      mod[name],
      undefined,
      \`[ESM] expected export "\${name}" on "\${specifier}"\`,
    );
  }
}

const { jsx } = await import("liveviewjs/jsx-runtime");
const { jsxDEV } = await import("liveviewjs/jsx-dev-runtime");
assert.equal(jsx("div", { id: "esm", children: "ok" }).toString(), '<div id="esm">ok</div>');
assert.equal(jsxDEV("span", { children: "dev" }).toString(), "<span>dev</span>");

console.log(\`[ESM] verified all \${checks.length} liveviewjs subpaths\`);
`;
}

function buildCjsCheckSource() {
  return `"use strict";
const assert = require("node:assert/strict");

const checks = ${JSON.stringify(SUBPATH_CHECKS, null, 2)};

for (const { specifier, exports: expectedExports } of checks) {
  const mod = require(specifier);
  for (const name of expectedExports) {
    assert.notEqual(
      mod[name],
      undefined,
      \`[CJS] expected export "\${name}" on "\${specifier}"\`,
    );
  }
}

const { jsx } = require("liveviewjs/jsx-runtime");
const { jsxDEV } = require("liveviewjs/jsx-dev-runtime");
assert.equal(jsx("div", { id: "cjs", children: "ok" }).toString(), '<div id="cjs">ok</div>');
assert.equal(jsxDEV("span", { children: "dev" }).toString(), "<span>dev</span>");

console.log(\`[CJS] verified all \${checks.length} liveviewjs subpaths\`);
`;
}

function buildTypesCheckSource() {
  return `import {
  createLiveView,
  html,
  JS,
  type LiveView,
  type LiveViewTemplate,
} from "liveviewjs";
import { Fragment, jsx, jsxs, type JSXChild } from "liveviewjs/jsx-runtime";
import { jsxDEV, type FragmentProps } from "liveviewjs/jsx-dev-runtime";
import {
  createLiveViewHandler,
  WebHmacSerDe,
  type WebLiveViewHandler,
} from "liveviewjs/web";
import {
  createFileSystemRouter,
  NodeExpressLiveViewServer,
  RedisPubSub,
  serveNode,
  type ServeNodeOptions,
} from "liveviewjs/node";
import {
  BunWebSocketAdaptor,
  serveBun,
  type ServeBunOptions,
} from "liveviewjs/bun";
import {
  createWorkerdDurableObjectClass,
  createWorkerdHandler,
  routeWorkerdToDurableObject,
  type CreateWorkerdHandlerOptions,
} from "liveviewjs/workerd";
import {
  compileTsxToLiveView,
  liveViewEsbuildPlugin,
  liveViewVitePlugin,
  type LiveViewPluginOptions,
} from "liveviewjs/vite";
import {
  createWasmSocketTransport,
  createWasmWorkerHost,
  renderStaticRoutes,
  type WasmWorkerHost,
} from "liveviewjs/wasm";
import {
  mountTestLiveView,
  querySelector,
  type MountTestLiveViewOptions,
  type TestElement,
  type TestLiveViewHandle,
} from "liveviewjs/test";

const view: LiveView<{ count: number }> = createLiveView<{ count: number }>({
  mount: (socket) => {
    socket.assign({ count: 0 });
  },
  render: (ctx): LiveViewTemplate => (
    <div id="counter" phx-click={JS.push("inc")}>
      {ctx.count}
    </div>
  ),
});

const raw: LiveViewTemplate = html\`<p>ok</p>\`;
const child: JSXChild = "hello";
const fragProps: FragmentProps = { children: child };
const nodeOpts: ServeNodeOptions = { port: 3000 };
const bunOpts: ServeBunOptions = { port: 3001 };
const workerdOpts: CreateWorkerdHandlerOptions = {};
const viteOpts: LiveViewPluginOptions = {};
const testOpts: MountTestLiveViewOptions = { url: "/counter" };

export const verifiedSymbols = {
  view,
  raw,
  fragProps,
  nodeOpts,
  bunOpts,
  workerdOpts,
  viteOpts,
  Fragment,
  jsx,
  jsxs,
  jsxDEV,
  createLiveViewHandler,
  WebHmacSerDe,
  createFileSystemRouter,
  NodeExpressLiveViewServer,
  RedisPubSub,
  serveNode,
  BunWebSocketAdaptor,
  serveBun,
  createWorkerdDurableObjectClass,
  createWorkerdHandler,
  routeWorkerdToDurableObject,
  compileTsxToLiveView,
  liveViewEsbuildPlugin,
  liveViewVitePlugin,
  createWasmSocketTransport,
  createWasmWorkerHost,
  renderStaticRoutes,
  mountTestLiveView,
  querySelector,
  testOpts,
};

export type VerifiedTypes = {
  handler: WebLiveViewHandler;
  workerHost: WasmWorkerHost;
  testHandle: TestLiveViewHandle;
  testElement: TestElement;
};
`;
}

ensureBuiltDist();

const tempRoot = mkdtempSync(join(tmpdir(), "liveviewjs-verify-pack-"));
try {
  const packDir = join(tempRoot, "packs");
  const consumerDir = join(tempRoot, "consumer");
  mkdirSync(packDir, { recursive: true });
  mkdirSync(consumerDir, { recursive: true });

  const liveviewjsTgz = packPackage(liveviewjsPkgDir, packDir, "liveviewjs");
  const createLiveviewjsTgz = packPackage(createLiveviewjsPkgDir, packDir, "create-liveviewjs");
  console.log(`Packed tarballs: ${liveviewjsTgz}, ${createLiveviewjsTgz}`);

  writeFileSync(
    join(consumerDir, "package.json"),
    `${JSON.stringify({ name: "liveviewjs-pack-smoke", private: true, type: "module" }, null, 2)}\n`,
    "utf8",
  );

  // Install packed tarballs plus optional peer dep `ws` required by `liveviewjs/node`
  execFileSync(
    "npm",
    ["install", "--no-audit", "--no-fund", liveviewjsTgz, createLiveviewjsTgz, "ws"],
    { cwd: consumerDir, stdio: "inherit" },
  );

  // Verify documentation files shipped inside installed liveviewjs package
  const installedLiveviewjs = join(consumerDir, "node_modules", "liveviewjs");
  for (const docFile of ["AGENTS.md", "README.md"]) {
    const docPath = join(installedLiveviewjs, docFile);
    assert.ok(existsSync(docPath), `Expected ${docFile} to be included in packed liveviewjs tarball`);
    assert.ok(readFileSync(docPath, "utf8").trim().length > 0, `Expected ${docFile} to be non-empty`);
  }
  console.log("Verified AGENTS.md and README.md in installed node_modules/liveviewjs/");

  // Verify ESM import across all 10 subpaths
  const esmScript = join(consumerDir, "check-esm.mjs");
  writeFileSync(esmScript, buildEsmCheckSource(), "utf8");
  execFileSync(process.execPath, [esmScript], { cwd: consumerDir, stdio: "inherit" });

  // Verify CJS require across all 10 subpaths
  const cjsScript = join(consumerDir, "check-cjs.cjs");
  writeFileSync(cjsScript, buildCjsCheckSource(), "utf8");
  execFileSync(process.execPath, [cjsScript], { cwd: consumerDir, stdio: "inherit" });

  // Verify TypeScript .d.ts resolution across all 10 subpaths via tsc --noEmit
  const tsconfigPath = join(consumerDir, "tsconfig.json");
  writeFileSync(
    tsconfigPath,
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2023",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          strict: true,
          skipLibCheck: true,
          noEmit: true,
          jsx: "react-jsx",
          jsxImportSource: "liveviewjs",
        },
        include: ["check-types.tsx"],
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  writeFileSync(join(consumerDir, "check-types.tsx"), buildTypesCheckSource(), "utf8");
  execFileSync(tscBin, ["-p", tsconfigPath, "--noEmit"], { cwd: consumerDir, stdio: "inherit" });
  console.log(`[Types] verified tsc --noEmit resolution across all ${SUBPATH_CHECKS.length} liveviewjs subpaths`);

  // Verify packed create-liveviewjs CLI binary for node & wasm runtimes
  const cliBin = join(consumerDir, "node_modules", ".bin", "create-liveviewjs");
  assert.ok(existsSync(cliBin), `Expected packed CLI binary at ${cliBin}`);

  const scaffolds = [
    {
      runtime: "node",
      expectedFiles: [
        "package.json",
        "tsconfig.json",
        "build.mjs",
        "AGENTS.md",
        "app/handler.ts",
        "app/client.ts",
        "app/server.ts",
        "app/routes/index.tsx",
      ],
    },
    {
      runtime: "wasm",
      expectedFiles: [
        "package.json",
        "tsconfig.json",
        "build.mjs",
        "AGENTS.md",
        "serve.mjs",
        "app/handler.ts",
        "app/client.ts",
        "app/worker.ts",
        "app/routes/index.tsx",
      ],
    },
  ];

  for (const { runtime, expectedFiles } of scaffolds) {
    const outDir = join(tempRoot, `scaffold-${runtime}`);
    execFileSync(cliBin, [outDir, "--runtime", runtime, "--no-install"], {
      cwd: consumerDir,
      stdio: "inherit",
    });
    for (const rel of expectedFiles) {
      assert.ok(
        existsSync(join(outDir, rel)),
        `[create-liveviewjs --runtime ${runtime}] expected scaffolded file ${rel}`,
      );
    }
    console.log(`[CLI] verified packed create-liveviewjs --runtime ${runtime} --no-install`);
  }

  // Verify packed `liveviewjs` UI component CLI (`bin` field + `list` + `add --core`/`--ai`/`--all` + strict consumer typecheck)
  const installedLvPkg = JSON.parse(
    readFileSync(join(consumerDir, "node_modules", "liveviewjs", "package.json"), "utf8"),
  );
  assert.equal(
    installedLvPkg.bin?.liveviewjs,
    "./dist/cli.mjs",
    `[liveviewjs] expected package.json bin.liveviewjs to be "./dist/cli.mjs"`,
  );
  const lvCliBin = join(consumerDir, "node_modules", ".bin", "liveviewjs");
  assert.ok(existsSync(lvCliBin), `Expected packed liveviewjs CLI binary at ${lvCliBin}`);

  const coreOnlyDir = join(consumerDir, "ui-core-only");
  execFileSync(lvCliBin, ["add", "--core", "--dir", "ui-core-only"], {
    cwd: consumerDir,
    stdio: "inherit",
  });
  for (const rel of ["button.tsx", "dialog.tsx", "checkbox.tsx", "select.tsx", "cn.ts", "theme.css", "index.ts"]) {
    assert.ok(
      existsSync(join(coreOnlyDir, rel)),
      `[liveviewjs add --core] expected copied file ui-core-only/${rel}`,
    );
  }
  assert.ok(
    !existsSync(join(coreOnlyDir, "conversation.tsx")),
    "[liveviewjs add --core] must not copy AI components",
  );

  const listOutput = execFileSync(lvCliBin, ["list"], { cwd: consumerDir, encoding: "utf8" });
  for (const name of ["button", "dialog", "checkbox", "select"]) {
    assert.ok(
      listOutput.includes(name),
      `[liveviewjs list] expected output to include "${name}"`,
    );
  }

  const listJson = JSON.parse(execFileSync(lvCliBin, ["list", "--json"], { cwd: consumerDir, encoding: "utf8" }));
  assert.ok(
    Array.isArray(listJson.components) && listJson.components.length >= 37,
    `[liveviewjs list --json] expected >= 37 components`,
  );

  const infoJson = JSON.parse(
    execFileSync(lvCliBin, ["info", "dialog", "--json"], { cwd: consumerDir, encoding: "utf8" }),
  );
  assert.equal(infoJson.name, "dialog");
  assert.ok(infoJson.exports.includes("showDialog"));

  const confirmInfoJson = JSON.parse(
    execFileSync(lvCliBin, ["info", "confirmation", "--json"], { cwd: consumerDir, encoding: "utf8" }),
  );
  assert.equal(confirmInfoJson.name, "confirmation");
  assert.ok(confirmInfoJson.exports.includes("Confirmation"));

  const aiOnlyDir = join(consumerDir, "ui-ai-only");
  execFileSync(lvCliBin, ["add", "--ai", "--dir", "ui-ai-only"], {
    cwd: consumerDir,
    stdio: "inherit",
  });
  for (const rel of [
    "conversation.tsx",
    "message.tsx",
    "prompt-input.tsx",
    "suggestion.tsx",
    "trace.tsx",
    "code-block.tsx",
    "reasoning.tsx",
    "tool.tsx",
    "confirmation.tsx",
    "plan.tsx",
    "queue.tsx",
    "sources.tsx",
    "context.tsx",
    "checkpoint.tsx",
    "artifact.tsx",
    "shimmer.tsx",
    "button.tsx",
    "theme.css",
    "index.ts",
  ]) {
    assert.ok(
      existsSync(join(aiOnlyDir, rel)),
      `[liveviewjs add --ai] expected copied file ui-ai-only/${rel}`,
    );
  }

  const dryRunDir = join(consumerDir, "ui-dry-run");
  const dryRunJson = JSON.parse(
    execFileSync(lvCliBin, ["add", "button", "--dir", "ui-dry-run", "--dry-run", "--json"], {
      cwd: consumerDir,
      encoding: "utf8",
    }),
  );
  assert.equal(dryRunJson.dryRun, true);
  assert.ok(!existsSync(dryRunDir), "[liveviewjs add --dry-run] must not create target directory");

  const uiOutDir = join(consumerDir, "ui-smoke");
  execFileSync(lvCliBin, ["add", "--all", "--dir", "ui-smoke"], {
    cwd: consumerDir,
    stdio: "inherit",
  });
  for (const rel of [
    "button.tsx",
    "dialog.tsx",
    "checkbox.tsx",
    "select.tsx",
    "trace.tsx",
    "code-block.tsx",
    "reasoning.tsx",
    "tool.tsx",
    "confirmation.tsx",
    "theme.css",
    "index.ts",
  ]) {
    assert.ok(
      existsSync(join(uiOutDir, rel)),
      `[liveviewjs add --all] expected copied file ui-smoke/${rel}`,
    );
  }

  const uiTsconfigPath = join(consumerDir, "tsconfig.ui.json");
  writeFileSync(
    uiTsconfigPath,
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2023",
          module: "esnext",
          moduleResolution: "bundler",
          strict: true,
          skipLibCheck: true,
          noEmit: true,
          jsx: "react-jsx",
          jsxImportSource: "liveviewjs",
        },
        include: ["ui-smoke/**/*.ts", "ui-smoke/**/*.tsx"],
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  execFileSync(tscBin, ["-p", uiTsconfigPath, "--noEmit"], { cwd: consumerDir, stdio: "inherit" });
  console.log("[CLI] verified packed liveviewjs list, add --all, and strict tsc check on copied UI templates");

  console.log("Packed tarball verification passed.");
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
