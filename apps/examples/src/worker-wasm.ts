import { BroadcastChannelPubSub, createWasmWorkerHost } from "liveviewjs/wasm";
import { createGalleryHandler, WASM_GALLERY_SIGNING_SECRET } from "./galleryApp";
import { normalizeBasePath } from "./galleryBasePath";
import { createSqliteWasmNotebookBackend } from "./liveviews/showcase/sqlite-studio/sqliteWasmBackend";
import { createSqliteWasmTodosStore } from "./liveviews/showcase/todos/sqliteWasmStore";
import { createSqliteWasmUploadsStore } from "./wasmUploadsStore";

declare const __EXAMPLES_BASE_PATH__: string | undefined;

const basePath = normalizeBasePath(
  typeof __EXAMPLES_BASE_PATH__ !== "undefined" ? __EXAMPLES_BASE_PATH__ : ""
);

const pubSub = new BroadcastChannelPubSub({
  channelPrefix: "liveviewjs:examples:pubsub:",
});

const uploadsStore = createSqliteWasmUploadsStore({ basePath });
const sqliteNotebookBackend = createSqliteWasmNotebookBackend({ basePath });
const todosStore = createSqliteWasmTodosStore({ basePath });

const handler = createGalleryHandler({
  basePath,
  signingSecret: WASM_GALLERY_SIGNING_SECRET,
  uploadsStore,
  sqliteNotebookBackend,
  todosStore,
  pubSub,
  clientScript: "/assets/client-wasm.js",
  tailwindScript: "/assets/tailwind.js",
});

createWasmWorkerHost({ handler });
