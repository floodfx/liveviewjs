import { execSync } from "child_process";
import fse from "fs-extra";
import * as path from "path";

export type TargetRuntime = "node" | "bun" | "workerd";

export const SUPPORTED_RUNTIMES: readonly TargetRuntime[] = ["node", "bun", "workerd"];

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

function runtimeBuildScript(runtime: TargetRuntime): string {
  const entryPoint = runtime === "workerd" ? "app/worker.ts" : "app/server.ts";
  const outfile = runtime === "workerd" ? "dist/worker.mjs" : "dist/server.mjs";
  const externals = runtime === "node" ? '["ws", "node:*"]' : '["node:*"]';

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
