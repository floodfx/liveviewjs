import { execSync } from "child_process";
import fse from "fs-extra";
import * as path from "path";

export type TargetRuntime = "node" | "bun" | "workerd" | "wasm";

export const SUPPORTED_RUNTIMES: readonly TargetRuntime[] = ["node", "bun", "workerd", "wasm"];

export type CreateAppArgs = {
  projectDir: string;
  runtime?: TargetRuntime;
  install: boolean;
  quiet?: boolean;
};

function runtimeServerSource(runtime: TargetRuntime): { filename: string; content: string } {
  if (runtime === "bun") {
    return {
      filename: "app/server.ts",
      content: `import process from "node:process";
import { serveBun } from "liveviewjs/bun";
import { createAppHandler, handleStaticAssets } from "./handler";

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const handler = createAppHandler(process.env.SESSION_SECRET ?? "dev-liveviewjs-secret");

const server = serveBun(handler, {
  port,
  onFallback: handleStaticAssets,
});

console.log(\`LiveViewJS (Bun) listening at http://127.0.0.1:\${server.port}\`);
`,
    };
  }

  if (runtime === "workerd") {
    return {
      filename: "app/worker.ts",
      content: `import {
  createWorkerdDurableObjectClass,
  createWorkerdHandler,
  routeWorkerdToDurableObject,
  type WorkerdDurableObjectNamespace,
} from "liveviewjs/workerd";
import { createAppHandler, handleStaticAssets } from "./handler";

interface WorkerEnv {
  SESSION_SECRET?: string;
  LIVEVIEW_ROOM?: WorkerdDurableObjectNamespace;
}

export const LiveViewRoom = createWorkerdDurableObjectClass<WorkerEnv>(
  (_state, env) => createAppHandler(env?.SESSION_SECRET ?? "dev-liveviewjs-secret"),
  { onFallback: handleStaticAssets }
);

export default {
  async fetch(req: Request, env?: WorkerEnv): Promise<Response> {
    if (env?.LIVEVIEW_ROOM) {
      return routeWorkerdToDurableObject(req, env.LIVEVIEW_ROOM, "default");
    }
    const direct = createWorkerdHandler(
      createAppHandler(env?.SESSION_SECRET ?? "dev-liveviewjs-secret"),
      { onFallback: handleStaticAssets }
    );
    return direct.fetch(req);
  },
};
`,
    };
  }

  if (runtime === "wasm") {
    return {
      filename: "app/worker.ts",
      content: `import { BroadcastChannelPubSub, createWasmWorkerHost } from "liveviewjs/wasm";
import { createAppHandler } from "./handler";

const handler = createAppHandler("wasm-liveviewjs-secret", {
  pubSub: new BroadcastChannelPubSub(),
});

createWasmWorkerHost({ handler });
`,
    };
  }

  return {
    filename: "app/server.ts",
    content: `import process from "node:process";
import { serveNode } from "liveviewjs/node";
import { createAppHandler, handleStaticAssets } from "./handler";

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const handler = createAppHandler(process.env.SESSION_SECRET ?? "dev-liveviewjs-secret");

serveNode(handler, {
  port,
  onFallback: handleStaticAssets,
});

console.log(\`LiveViewJS (Node.js) listening at http://127.0.0.1:\${port}\`);
`,
  };
}

function wasmClientSource(): string {
  return `import "phoenix_html";
import { Socket } from "phoenix";
import { LiveSocket } from "phoenix_live_view";
import { createWasmSocketTransport } from "liveviewjs/wasm";

const worker = new Worker("/assets/worker.js", { type: "module" });
const transport = createWasmSocketTransport({ worker });
const csrfToken = document.querySelector("meta[name='csrf-token']")?.getAttribute("content");
const liveSocket = new LiveSocket("/live", Socket, {
  transport,
  params: { _csrf_token: csrfToken },
});

liveSocket.connect();

// iOS Safari may emit pagehide (causing phoenix.Socket to set closeWasClean = true)
// and later resume with visibilitychange without emitting pageshow.
let hiddenByPageHide = false;
window.addEventListener(
  "pagehide",
  () => {
    hiddenByPageHide = liveSocket.isConnected();
  },
  true
);
window.addEventListener("pageshow", () => {
  hiddenByPageHide = false;
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && hiddenByPageHide && !liveSocket.isConnected()) {
    hiddenByPageHide = false;
    liveSocket.connect();
  }
});

(window as unknown as { liveSocket?: LiveSocket }).liveSocket = liveSocket;
`;
}

function wasmStaticServerSource(): string {
  return `import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import { extname, join, resolve } from "node:path";
import process from "node:process";

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const distDir = resolve("dist");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const relPath = decodeURIComponent(url.pathname).replace(/^\\/+/, "");
  let target = resolve(distDir, relPath);
  if (!target.startsWith(distDir)) {
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }
  if (existsSync(target) && statSync(target).isDirectory()) {
    target = join(target, "index.html");
  } else if (!existsSync(target) && existsSync(join(target, "index.html"))) {
    target = join(target, "index.html");
  }
  if (!existsSync(target) || !statSync(target).isFile()) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }
  const contentType = MIME_TYPES[extname(target)] ?? "application/octet-stream";
  res.writeHead(200, { "content-type": contentType, "cache-control": "public, max-age=0" });
  createReadStream(target).pipe(res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(\`LiveViewJS (WASM static preview) listening at http://127.0.0.1:\${port}\`);
});
`;
}

function runtimeBuildScript(runtime: TargetRuntime): string {
  if (runtime === "wasm") {
    return `import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { liveViewEsbuildPlugin } from "liveviewjs/vite";
import { renderStaticRoutes } from "liveviewjs/wasm";

await mkdir("dist/assets", { recursive: true });

await build({
  entryPoints: ["app/client.ts"],
  outfile: "dist/assets/client.js",
  bundle: true,
  format: "esm",
  platform: "browser",
});

await build({
  entryPoints: ["app/worker.ts"],
  outfile: "dist/assets/worker.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  plugins: [liveViewEsbuildPlugin()],
});

const ssgHandlerOut = resolve("dist/.ssg-handler.mjs");
try {
  await build({
    entryPoints: ["app/handler.ts"],
    outfile: ssgHandlerOut,
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    plugins: [liveViewEsbuildPlugin()],
  });

  const { createAppHandler } = await import(pathToFileURL(ssgHandlerOut).href);
  const handler = createAppHandler("wasm-liveviewjs-secret");
  const pages = await renderStaticRoutes({
    handler,
    routes: ["/", "/about"],
  });

  for (const page of pages) {
    const outPath = resolve("dist", page.relativeHtmlPath);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, page.html, "utf8");
  }
} finally {
  await rm(ssgHandlerOut, { force: true });
}
`;
  }

  const entryPoint = runtime === "workerd" ? "app/worker.ts" : "app/server.ts";
  const outfile = runtime === "workerd" ? "dist/worker.mjs" : "dist/server.mjs";
  const externals = runtime === "node" ? '["ws", "redis", "node:*"]' : '["node:*"]';

  return `import { mkdir, readFile } from "node:fs/promises";
import { build } from "esbuild";
import { liveViewEsbuildPlugin } from "liveviewjs/vite";

await mkdir("dist", { recursive: true });
await mkdir("public/assets", { recursive: true });

await build({
  entryPoints: ["app/client.ts"],
  outfile: "public/assets/client.js",
  bundle: true,
  format: "esm",
  platform: "browser",
});

const clientJs = await readFile("public/assets/client.js", "utf8");

await build({
  entryPoints: [${JSON.stringify(entryPoint)}],
  outfile: ${JSON.stringify(outfile)},
  bundle: true,
  format: "esm",
  platform: "node",
  external: ${externals},
  define: {
    __CLIENT_JS__: JSON.stringify(clientJs),
  },
  plugins: [liveViewEsbuildPlugin()],
});
`;
}

async function createApp({ projectDir, runtime = "node", install, quiet }: CreateAppArgs) {
  if (!SUPPORTED_RUNTIMES.includes(runtime)) {
    throw new Error(
      `Unsupported runtime "${runtime}". Expected one of: ${SUPPORTED_RUNTIMES.join(", ")}`
    );
  }

  const majorNode = Number.parseInt(process.versions.node.split(".")[0] ?? "0", 10);
  if (majorNode < 18) {
    console.log(`🚨 Oops, Node v${process.versions.node} detected. LiveViewJS requires Node.js 18+.`);
    process.exit(1);
  }

  const relativeProjectDir = path.relative(process.cwd(), projectDir);
  const projectDirIsCurrentDir = relativeProjectDir === "";
  if (!projectDirIsCurrentDir) {
    if (fse.existsSync(projectDir)) {
      console.log(`🚨 Oops, "${relativeProjectDir}" already exists. Please try again with a different directory.`);
      process.exit(1);
    } else {
      await fse.mkdirp(projectDir);
    }
  }

  const excludes = ["node_modules", "dist"];
  const projectTemplate = path.resolve(__dirname, "templates", "liveviewjs-app");
  await fse.copy(projectTemplate, projectDir, {
    filter: (src) => !excludes.includes(path.basename(src)),
  });

  // Write runtime-tailored entrypoint and build.mjs
  const entry = runtimeServerSource(runtime);
  await fse.writeFile(path.join(projectDir, entry.filename), entry.content, "utf8");
  await fse.writeFile(path.join(projectDir, "build.mjs"), runtimeBuildScript(runtime), "utf8");

  if (runtime === "wasm") {
    await fse.writeFile(path.join(projectDir, "app/client.ts"), wasmClientSource(), "utf8");
    await fse.writeFile(path.join(projectDir, "serve.mjs"), wasmStaticServerSource(), "utf8");
  }

  if (runtime === "workerd") {
    const wranglerToml = `name = "${path.basename(projectDir).toLowerCase().replace(/[^a-z0-9-]/g, "-") || "liveviewjs-app"}"
main = "dist/worker.mjs"
compatibility_date = "2025-01-01"
compatibility_flags = ["nodejs_compat"]

[[durable_objects.bindings]]
name = "LIVEVIEW_ROOM"
class_name = "LiveViewRoom"

[[migrations]]
tag = "v1"
new_classes = ["LiveViewRoom"]
`;
    await fse.writeFile(path.join(projectDir, "wrangler.toml"), wranglerToml, "utf8");
  }

  // Tailor package.json name, scripts, and dependencies for the chosen runtime
  const pkgPath = path.join(projectDir, "package.json");
  const pkg = await fse.readJson(pkgPath);
  const dirName = path.basename(projectDir);
  if (dirName) {
    pkg.name = dirName.toLowerCase().replace(/[^a-z0-9-_]/g, "-");
  }
  if (runtime === "bun") {
    pkg.scripts.start = "npm run build && bun run dist/server.mjs";
    delete pkg.dependencies.ws;
  } else if (runtime === "workerd") {
    pkg.scripts.start = "npm run build && npx wrangler dev";
    delete pkg.dependencies.ws;
  } else if (runtime === "wasm") {
    pkg.scripts.start = "npm run build && node serve.mjs";
    delete pkg.dependencies.ws;
  }
  await fse.writeJson(pkgPath, pkg, { spaces: 2 });

  // Rename dotfiles
  const dotfiles = ["gitignore", "env"];
  await Promise.all(
    dotfiles.map(async (dotfile) => {
      if (fse.existsSync(path.join(projectDir, dotfile))) {
        return fse.rename(path.join(projectDir, dotfile), path.join(projectDir, `.${dotfile}`));
      }
    })
  );

  if (install) {
    execSync("npm install", { stdio: "inherit", cwd: projectDir });
  }

  if (!quiet) {
    const cdFirstMessage = !projectDirIsCurrentDir
      ? `\`cd\` into "${path.relative(process.cwd(), projectDir)}". `
      : "";
    const installMessage = !install ? "Run `npm install` to install dependencies. " : "";
    console.log(
      `⏩ LiveViewJS (${runtime}) app created! ${cdFirstMessage}${installMessage}Run \`npm run start\` to launch your app.`
    );
  }
}

export { createApp };
