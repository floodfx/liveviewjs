import * as esbuild from "esbuild-wasm";
import * as liveviewjs from "liveviewjs";
import * as jsxRuntime from "liveviewjs/jsx-runtime";
import { compileTsxToLiveView, createHotReloadLiveViewProxy } from "liveviewjs/vite";
import * as liveviewWasm from "liveviewjs/wasm";
import * as liveviewWeb from "liveviewjs/web";
import * as zod from "zod";
import type { LiveView, LiveViewHtmlPageTemplate } from "liveviewjs";

const SIGNING_SECRET = "liveviewjs-browser-playground-wasm-secret";

interface CompileRequestMessage {
  type: "playground:compile";
  id: number;
  code: string;
  wasmUrl?: string;
}

interface CompileErrorPayload {
  type: "playground:compile-error";
  id: number;
  stage: "syntax" | "transform" | "module" | "runtime";
  message: string;
  line?: number;
  column?: number;
  lineText?: string;
}

interface CompileSuccessPayload {
  type: "playground:compile-ok";
  id: number;
  rootHtml: string;
  csrfToken: string;
  compileMs: number;
  staticHoisted: boolean;
}

interface RuntimeErrorPayload {
  type: "playground:runtime-error";
  stage: string;
  message: string;
}

const workerGlobal = self as unknown as {
  location: Location;
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
};

const MODULE_REGISTRY: Record<string, unknown> = {
  liveviewjs,
  "liveviewjs/jsx-runtime": jsxRuntime,
  "liveviewjs/jsx-dev-runtime": jsxRuntime,
  "liveviewjs/web": liveviewWeb,
  "liveviewjs/wasm": liveviewWasm,
  zod,
};

const playgroundPageTemplate: LiveViewHtmlPageTemplate = (_title, csrfToken, content) =>
  liveviewjs.html`<!--CSRF:${csrfToken}-->${content}`;

let esbuildInitPromise: Promise<void> | null = null;

function ensureEsbuildInitialized(wasmUrl?: string): Promise<void> {
  if (!esbuildInitPromise) {
    const resolvedWasmUrl =
      wasmUrl ?? new URL("/playground/esbuild.wasm", workerGlobal.location.origin).href;
    esbuildInitPromise = esbuild
      .initialize({
        wasmURL: resolvedWasmUrl,
        worker: false,
      })
      .catch((err) => {
        esbuildInitPromise = null;
        throw err;
      });
  }
  return esbuildInitPromise;
}

function isLiveViewLike(value: unknown): value is LiveView {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Partial<LiveView>).render === "function"
  );
}

function extractLiveViewExport(exportsObj: Record<string, unknown>, moduleExports: unknown): LiveView {
  if (isLiveViewLike(moduleExports)) {
    return moduleExports;
  }
  if (isLiveViewLike(exportsObj.default)) {
    return exportsObj.default;
  }
  for (const val of Object.values(exportsObj)) {
    if (isLiveViewLike(val)) {
      return val;
    }
  }
  throw new Error(
    "No LiveView export found. Export a view created with createLiveView({ ... }) as default or a named export."
  );
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

function createHandlerForView(view: LiveView) {
  const router = liveviewjs.createModuleMapRouter({
    "index.tsx": { default: view },
  });
  const rootMatch = router.match("/");
  router.match = () => rootMatch;

  return liveviewWeb.createLiveViewHandler({
    router,
    htmlPageTemplate: playgroundPageTemplate,
    signingSecret: SIGNING_SECRET,
    pubSub: new liveviewWasm.BroadcastChannelPubSub({
      channelPrefix: "liveviewjs:playground:",
    }),
  });
}

function parsePlaygroundSsrHtml(rawHtml: string): { csrfToken: string; rootHtml: string } {
  const prefix = "<!--CSRF:";
  if (!rawHtml.startsWith(prefix)) {
    throw new Error("Unexpected SSR response format from playground handler");
  }
  const endMarker = rawHtml.indexOf("-->", prefix.length);
  if (endMarker === -1) {
    throw new Error("Missing CSRF marker in playground SSR response");
  }
  const csrfToken = rawHtml.slice(prefix.length, endMarker);
  const rootHtml = rawHtml.slice(endMarker + 3);
  return { csrfToken, rootHtml };
}

function wrapLiveViewWithErrorBoundary(view: LiveView): LiveView {
  const reportRuntimeError = (stage: string, err: unknown) => {
    const payload: RuntimeErrorPayload = {
      type: "playground:runtime-error",
      stage,
      message: formatErrorMessage(err),
    };
    workerGlobal.postMessage(payload);
  };

  return {
    async mount(socket, session, params) {
      return await view.mount(socket, session, params);
    },
    async handleParams(url, socket, params) {
      try {
        return await view.handleParams(url, socket, params);
      } catch (err) {
        reportRuntimeError("handleParams", err);
      }
    },
    async handleEvent(event, socket) {
      try {
        return await view.handleEvent(event, socket);
      } catch (err) {
        reportRuntimeError("handleEvent", err);
      }
    },
    async handleInfo(info, socket) {
      try {
        return await view.handleInfo(info, socket);
      } catch (err) {
        reportRuntimeError("handleInfo", err);
      }
    },
    async handleAsync(name, outcome, socket) {
      if (!view.handleAsync) return;
      try {
        return await view.handleAsync(name, outcome, socket);
      } catch (err) {
        reportRuntimeError("handleAsync", err);
      }
    },
    async render(context, meta) {
      return await view.render(context, meta);
    },
    async shutdown(id, context) {
      try {
        return await view.shutdown(id, context);
      } catch (err) {
        reportRuntimeError("shutdown", err);
      }
    },
  };
}

const fallbackView: LiveView = liveviewjs.createLiveView({
  render() {
    return liveviewjs.html`<div class="p-6 text-sm text-slate-500">Loading LiveViewJS Playground…</div>`;
  },
});

let currentLiveView: LiveView = fallbackView;

const hotReloadProxy = createHotReloadLiveViewProxy(() => currentLiveView);
const liveHandler = createHandlerForView(hotReloadProxy);
const workerHost = liveviewWasm.createWasmWorkerHost({
  handler: liveHandler,
  workerScope: null,
});

function sandboxRequire(specifier: string): unknown {
  if (Object.prototype.hasOwnProperty.call(MODULE_REGISTRY, specifier)) {
    return MODULE_REGISTRY[specifier];
  }
  throw new Error(
    `Unsupported import "${specifier}" in browser playground. Available modules: liveviewjs, zod.`
  );
}

async function handleCompileRequest(msg: CompileRequestMessage): Promise<void> {
  const start = performance.now();

  try {
    await ensureEsbuildInitialized(msg.wasmUrl);
  } catch (err) {
    const errorMsg: CompileErrorPayload = {
      type: "playground:compile-error",
      id: msg.id,
      stage: "transform",
      message: `Failed to initialize esbuild-wasm: ${formatErrorMessage(err)}`,
    };
    workerGlobal.postMessage(errorMsg);
    return;
  }

  // Step 1: Compile TSX -> static-hoisted html`...` templates via liveviewjs/vite
  let hoistedCode = msg.code;
  let staticHoisted = false;
  let prependedLines = 0;

  try {
    const compiled = compileTsxToLiveView(msg.code, "playground.tsx", {
      importSource: "liveviewjs",
    });
    hoistedCode = compiled.code;
    staticHoisted = compiled.transformed;
    if (staticHoisted) {
      const origLines = msg.code.split("\n").length;
      const newLines = hoistedCode.split("\n").length;
      prependedLines = Math.max(0, newLines - origLines);
    }
  } catch (err: any) {
    const rawMessage = typeof err?.message === "string" ? err.message : String(err);
    const cleanMessage = rawMessage.replace(/^\[liveviewjs\/vite\]\s*Syntax error in playground\.tsx:\d+:\d+:\s*/, "");
    const line = typeof err?.line === "number" ? err.line : undefined;
    const column = typeof err?.column === "number" ? err.column : undefined;
    const lineText =
      line !== undefined ? msg.code.split("\n")[Math.max(0, line - 1)] : undefined;
    const errorMsg: CompileErrorPayload = {
      type: "playground:compile-error",
      id: msg.id,
      stage: "syntax",
      message: cleanMessage,
      line,
      column,
      lineText,
    };
    workerGlobal.postMessage(errorMsg);
    return;
  }

  // Step 2: Strip TypeScript types + lower ESM to CommonJS via esbuild-wasm
  let jsCode: string;
  try {
    const transformed = await esbuild.transform(hoistedCode, {
      loader: "ts",
      format: "cjs",
      target: "es2022",
      sourcefile: "playground.tsx",
    });
    jsCode = transformed.code;
  } catch (err: any) {
    const firstErr = Array.isArray(err?.errors) && err.errors.length > 0 ? err.errors[0] : null;
    const rawLine = firstErr?.location?.line;
    const adjustedLine =
      typeof rawLine === "number" ? Math.max(1, rawLine - prependedLines) : undefined;
    const column =
      typeof firstErr?.location?.column === "number" ? firstErr.location.column + 1 : undefined;
    const errorMsg: CompileErrorPayload = {
      type: "playground:compile-error",
      id: msg.id,
      stage: "transform",
      message: firstErr?.text ?? formatErrorMessage(err),
      line: adjustedLine,
      column,
      lineText:
        adjustedLine !== undefined
          ? msg.code.split("\n")[Math.max(0, adjustedLine - 1)]
          : firstErr?.location?.lineText,
    };
    workerGlobal.postMessage(errorMsg);
    return;
  }

  // Step 3: Evaluate compiled module cleanly in worker sandbox
  let candidateView: LiveView;
  try {
    const exportsObj: Record<string, unknown> = {};
    const moduleObj: { exports: unknown } = { exports: exportsObj };
    const fn = new Function("require", "exports", "module", jsCode);
    fn(sandboxRequire, exportsObj, moduleObj);
    const extracted = extractLiveViewExport(
      (typeof moduleObj.exports === "object" && moduleObj.exports !== null
        ? (moduleObj.exports as Record<string, unknown>)
        : exportsObj),
      moduleObj.exports
    );
    candidateView = wrapLiveViewWithErrorBoundary(extracted);
  } catch (err) {
    const errorMsg: CompileErrorPayload = {
      type: "playground:compile-error",
      id: msg.id,
      stage: "module",
      message: formatErrorMessage(err),
    };
    workerGlobal.postMessage(errorMsg);
    return;
  }

  // Step 4: Dry-run SSR before swapping live view so errors never break the working preview
  try {
    const dryRunHandler = createHandlerForView(candidateView);
    const dryRes = await dryRunHandler.handleHttp(new Request("http://liveview.wasm/"));
    if (!dryRes || dryRes.status !== 200) {
      throw new Error(`Initial render returned HTTP ${dryRes?.status ?? 500}`);
    }
    const rawHtml = await dryRes.text();
    const { csrfToken, rootHtml } = parsePlaygroundSsrHtml(rawHtml);

    // Swap active LiveView for hotReloadProxy now that SSR succeeded!
    currentLiveView = candidateView;

    const compileMs = Math.max(1, Math.round(performance.now() - start));
    const okMsg: CompileSuccessPayload = {
      type: "playground:compile-ok",
      id: msg.id,
      rootHtml,
      csrfToken,
      compileMs,
      staticHoisted,
    };
    workerGlobal.postMessage(okMsg);
  } catch (err) {
    const errorMsg: CompileErrorPayload = {
      type: "playground:compile-error",
      id: msg.id,
      stage: "runtime",
      message: `Render / mount error: ${formatErrorMessage(err)}`,
    };
    workerGlobal.postMessage(errorMsg);
  }
}

workerGlobal.addEventListener("message", (event: MessageEvent) => {
  // Transferred MessagePorts belong to LiveViewJS WASM WebSocket / HTTP transport
  if (event.ports && event.ports.length > 0) {
    workerHost.handleMessageEvent(event);
    return;
  }

  const data = event.data;
  if (!data || typeof data !== "object") {
    return;
  }

  if (data.type === "playground:compile" && typeof data.code === "string") {
    void handleCompileRequest(data as CompileRequestMessage);
  }
});

workerGlobal.postMessage({ type: "playground:worker-ready" });
