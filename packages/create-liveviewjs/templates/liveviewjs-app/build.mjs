import { mkdir, readFile } from "node:fs/promises";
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
  entryPoints: ["app/server.ts"],
  outfile: "dist/server.mjs",
  bundle: true,
  format: "esm",
  platform: "node",
  external: ["ws", "node:*"],
  define: {
    __CLIENT_JS__: JSON.stringify(clientJs),
  },
  plugins: [liveViewEsbuildPlugin()],
});
