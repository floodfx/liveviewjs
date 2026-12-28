import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { serveNode, type NodeLiveViewServerHandle } from "liveviewjs/node";
import { createGalleryHandler, createGalleryRouter } from "./galleryApp";
import { createMemoryUploadsStore } from "./liveviews/tsx/uploadsTsx";

const currentDir = dirname(fileURLToPath(import.meta.url));

export const galleryRouter = createGalleryRouter();

export interface GalleryServerHandle {
  url: string;
  port: number;
  close(): Promise<void>;
}

export async function startGalleryServer(options?: {
  port?: number;
  hostname?: string;
}): Promise<GalleryServerHandle> {
  const clientBundlePath = resolve(currentDir, "client.js");
  const clientJs = readFileSync(clientBundlePath, "utf8");
  const tailwindJs = readFileSync(resolve(currentDir, "tailwind.js"), "utf8");
  const libreFranklinRegular = readFileSync(
    resolve(currentDir, "fonts/LibreFranklin-VariableFont_wght.ttf")
  );
  const libreFranklinItalic = readFileSync(
    resolve(currentDir, "fonts/LibreFranklin-Italic-VariableFont_wght.ttf")
  );

  const handler = createGalleryHandler({
    signingSecret: process.env.SESSION_SECRET ?? "liveviewjs-examples-gallery-secret",
    uploadsStore: createMemoryUploadsStore("Memory (Node)"),
    clientScript: "/assets/client.js",
    tailwindScript: "/assets/tailwind.js",
  });

  const hostname = options?.hostname ?? process.env.HOST ?? "127.0.0.1";
  const requestedPort = options?.port ?? Number.parseInt(process.env.PORT ?? "4000", 10);

  const handle: NodeLiveViewServerHandle = serveNode(handler, {
    port: requestedPort,
    hostname,
    onFallback(req) {
      const url = new URL(req.url);
      if (url.pathname === "/assets/client.js") {
        return new Response(clientJs, {
          status: 200,
          headers: {
            "content-type": "text/javascript; charset=utf-8",
            "cache-control": "public, max-age=0",
          },
        });
      }
      if (url.pathname === "/assets/tailwind.js") {
        return new Response(tailwindJs, {
          status: 200,
          headers: {
            "content-type": "text/javascript; charset=utf-8",
            "cache-control": "public, max-age=0",
          },
        });
      }
      if (url.pathname === "/assets/fonts/LibreFranklin-VariableFont_wght.ttf") {
        return new Response(libreFranklinRegular, {
          status: 200,
          headers: {
            "content-type": "font/ttf",
            "cache-control": "public, max-age=31536000, immutable",
          },
        });
      }
      if (url.pathname === "/assets/fonts/LibreFranklin-Italic-VariableFont_wght.ttf") {
        return new Response(libreFranklinItalic, {
          status: 200,
          headers: {
            "content-type": "font/ttf",
            "cache-control": "public, max-age=31536000, immutable",
          },
        });
      }
      if (url.pathname === "/assets/demo-theme-v1.css") {
        return new Response("/* demo theme v1 (stale) */\n", {
          status: 200,
          headers: {
            "content-type": "text/css; charset=utf-8",
            "cache-control": "public, max-age=0",
          },
        });
      }
      if (url.pathname === "/assets/demo-theme-v2.css") {
        return new Response("/* demo theme v2 (latest) */\n", {
          status: 200,
          headers: {
            "content-type": "text/css; charset=utf-8",
            "cache-control": "public, max-age=0",
          },
        });
      }
      if (url.pathname === "/favicon.ico") {
        return new Response(null, { status: 204 });
      }
      return undefined;
    },
  });

  await new Promise<void>((resolveReady) => {
    if (handle.server.listening) resolveReady();
    else handle.server.once("listening", () => resolveReady());
  });

  const { port } = handle.server.address() as AddressInfo;
  const url = `http://${hostname}:${port}`;
  return {
    url,
    port,
    close: () => handle.close(),
  };
}

const isMainEntry =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMainEntry) {
  startGalleryServer().then(({ url }) => {
    console.log(`LIVEVIEWJS_EXAMPLES_READY=${url}`);
    console.log(`LiveViewJS TSX Examples Gallery running at ${url}`);
  });
}
