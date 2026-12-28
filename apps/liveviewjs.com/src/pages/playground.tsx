import React, { useCallback, useEffect, useRef, useState } from "react";
import { useColorMode } from "@docusaurus/theme-common";
import Layout from "@theme/Layout";
import CodeEditor from "@site/src/components/Playground/CodeEditor";
import { decodeCodeFromHash, encodeCodeToHash } from "@site/src/components/Playground/shareUrl";
import {
  DEFAULT_TEMPLATE,
  findTemplateById,
  PLAYGROUND_TEMPLATES,
} from "@site/src/components/Playground/templates";
import WireTelemetryBar, {
  type WireFrameRecord,
} from "@site/src/components/Playground/WireTelemetryBar";
import styles from "./playground.module.css";

interface PlaygroundErrorState {
  stage: string;
  message: string;
  line?: number;
  column?: number;
}

interface PendingSsrPayload {
  id: number;
  rootHtml: string;
  csrfToken: string;
}

const DEBOUNCE_MS = 380;
const MAX_WIRE_FRAMES = 60;

function stageLabel(stage: string): string {
  switch (stage) {
    case "syntax":
      return "TSX Syntax Error";
    case "transform":
      return "TypeScript Compile Error";
    case "module":
      return "Module Error";
    case "runtime":
      return "Runtime Error";
    default:
      return `Runtime Error (${stage})`;
  }
}

function PlaygroundWorkspace(): JSX.Element {
  const { colorMode } = useColorMode();

  const [templateId, setTemplateId] = useState<string>(DEFAULT_TEMPLATE.id);
  const [code, setCode] = useState<string>(DEFAULT_TEMPLATE.code);
  const [status, setStatus] = useState<"booting" | "compiling" | "ready" | "error">("booting");
  const [compileMs, setCompileMs] = useState<number | null>(null);
  const [staticHoisted, setStaticHoisted] = useState<boolean>(true);
  const [error, setError] = useState<PlaygroundErrorState | null>(null);
  const [connected, setConnected] = useState<boolean>(false);
  const [frames, setFrames] = useState<WireFrameRecord[]>([]);
  const [shareState, setShareState] = useState<"idle" | "copied" | "error">("idle");

  const workerRef = useRef<Worker | null>(null);
  const workerReadyRef = useRef<boolean>(false);
  const previewReadyRef = useRef<boolean>(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const compileIdRef = useRef<number>(0);
  const pendingCompileCodeRef = useRef<string | null>(null);
  const pendingSsrRef = useRef<PendingSsrPayload | null>(null);
  const frameSeqRef = useRef<number>(0);
  const debounceTimerRef = useRef<number | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const hasHydratedHashRef = useRef<boolean>(false);
  const latestCodeRef = useRef<string>(DEFAULT_TEMPLATE.code);
  const colorModeRef = useRef<"light" | "dark">(colorMode === "dark" ? "dark" : "light");

  latestCodeRef.current = code;
  colorModeRef.current = colorMode === "dark" ? "dark" : "light";

  const syncPreviewTheme = useCallback((theme: "light" | "dark") => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !previewReadyRef.current) return;
    win.postMessage({ type: "playground:theme", theme }, window.location.origin);
  }, []);

  const flushSsrToPreview = useCallback((payload: PendingSsrPayload) => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !previewReadyRef.current) {
      pendingSsrRef.current = payload;
      return;
    }
    pendingSsrRef.current = null;
    win.postMessage(
      {
        type: "playground:apply-ssr",
        id: payload.id,
        rootHtml: payload.rootHtml,
        csrfToken: payload.csrfToken,
      },
      window.location.origin
    );
  }, []);

  const triggerCompile = useCallback((sourceCode: string) => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const worker = workerRef.current;
    if (!worker || !workerReadyRef.current) {
      pendingCompileCodeRef.current = sourceCode;
      return;
    }
    const id = ++compileIdRef.current;
    setStatus("compiling");
    worker.postMessage({
      type: "playground:compile",
      id,
      code: sourceCode,
      wasmUrl: new URL("/playground/esbuild.wasm", window.location.origin).href,
    });
  }, []);

  // Sync Docusaurus theme with preview iframe
  useEffect(() => {
    syncPreviewTheme(colorMode === "dark" ? "dark" : "light");
  }, [colorMode, syncPreviewTheme]);

  // Boot lazy Web Worker + bridge preview iframe messages ONLY on /playground
  useEffect(() => {
    let disposed = false;

    const worker = new Worker("/playground/playground-worker.js", { type: "module" });
    workerRef.current = worker;

    const onWorkerMessage = (event: MessageEvent) => {
      if (disposed) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "playground:worker-ready") {
        workerReadyRef.current = true;
        if (hasHydratedHashRef.current) {
          const toCompile = pendingCompileCodeRef.current ?? latestCodeRef.current;
          pendingCompileCodeRef.current = null;
          triggerCompile(toCompile);
        }
        return;
      }

      if (data.type === "playground:compile-ok") {
        if (typeof data.id === "number" && data.id < compileIdRef.current) {
          return;
        }
        setError(null);
        setStatus("ready");
        setCompileMs(typeof data.compileMs === "number" ? data.compileMs : null);
        setStaticHoisted(Boolean(data.staticHoisted));
        flushSsrToPreview({
          id: data.id,
          rootHtml: data.rootHtml,
          csrfToken: data.csrfToken,
        });
        return;
      }

      if (data.type === "playground:compile-error") {
        if (typeof data.id === "number" && data.id < compileIdRef.current) {
          return;
        }
        setStatus("error");
        setError({
          stage: typeof data.stage === "string" ? data.stage : "syntax",
          message: typeof data.message === "string" ? data.message : "Compilation failed",
          line: typeof data.line === "number" ? data.line : undefined,
          column: typeof data.column === "number" ? data.column : undefined,
        });
        return;
      }

      if (data.type === "playground:runtime-error") {
        setStatus("error");
        setError({
          stage: typeof data.stage === "string" ? data.stage : "runtime",
          message: typeof data.message === "string" ? data.message : "Runtime error",
        });
      }
    };

    const onWorkerError = (err: ErrorEvent) => {
      if (disposed) return;
      setStatus("error");
      setError({
        stage: "runtime",
        message: err.message || "Playground Web Worker encountered an unexpected error.",
      });
    };

    worker.addEventListener("message", onWorkerMessage);
    worker.addEventListener("error", onWorkerError);

    const onWindowMessage = (event: MessageEvent) => {
      if (disposed) return;
      if (event.origin !== window.location.origin) return;
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;

      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "playground:preview-ready") {
        previewReadyRef.current = true;
        syncPreviewTheme(colorModeRef.current);
        if (pendingSsrRef.current) {
          flushSsrToPreview(pendingSsrRef.current);
        }
        return;
      }

      if (data.type === "playground:connect-port" && event.ports && event.ports[0]) {
        const port = event.ports[0];
        worker.postMessage(
          {
            type: "liveviewjs:wasm-connect",
            url: typeof data.url === "string" ? data.url : "/live",
            origin: window.location.origin,
          },
          [port]
        );
        return;
      }

      if (data.type === "playground:connection") {
        setConnected(Boolean(data.connected));
        return;
      }

      if (data.type === "playground:wire-frame") {
        const record: WireFrameRecord = {
          id: ++frameSeqRef.current,
          direction: data.direction === "out" ? "out" : "in",
          event: typeof data.event === "string" ? data.event : "frame",
          bytes: typeof data.bytes === "number" ? data.bytes : 0,
          payload: data.payload,
          raw: typeof data.raw === "string" ? data.raw : "",
          hasKeyedMove: Boolean(data.hasKeyedMove),
          timestamp: typeof data.timestamp === "number" ? data.timestamp : Date.now(),
        };
        setFrames((prev) => {
          const next = [...prev, record];
          return next.length > MAX_WIRE_FRAMES ? next.slice(next.length - MAX_WIRE_FRAMES) : next;
        });
      }
    };

    window.addEventListener("message", onWindowMessage);

    // Ping iframe in case it already loaded before React hydrated
    const pingIframe = () => {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          { type: "playground:ping" },
          window.location.origin
        );
      } catch {
        // Ignore cross-origin/unmounted errors during initial mount
      }
    };
    pingIframe();
    const pingRetryTimer = window.setTimeout(() => {
      if (!previewReadyRef.current) pingIframe();
    }, 150);

    // Restore #code=... from URL hash if present before running initial compile
    void (async () => {
      const restored = await decodeCodeFromHash(window.location.hash);
      if (disposed) return;
      hasHydratedHashRef.current = true;
      if (restored !== null) {
        const matched = PLAYGROUND_TEMPLATES.find((t) => t.code === restored);
        setTemplateId(matched ? matched.id : "custom");
        setCode(restored);
        latestCodeRef.current = restored;
        triggerCompile(restored);
      } else {
        triggerCompile(latestCodeRef.current);
      }
    })();

    return () => {
      disposed = true;
      window.clearTimeout(pingRetryTimer);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
      window.removeEventListener("message", onWindowMessage);
      worker.removeEventListener("message", onWorkerMessage);
      worker.removeEventListener("error", onWorkerError);
      worker.terminate();
      workerRef.current = null;
      workerReadyRef.current = false;
      previewReadyRef.current = false;
    };
  }, [flushSsrToPreview, syncPreviewTheme, triggerCompile]);

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      setCode(nextCode);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        triggerCompile(nextCode);
      }, DEBOUNCE_MS);
    },
    [triggerCompile]
  );

  const handleTemplateChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      const nextId = event.target.value;
      const tpl = findTemplateById(nextId);
      if (!tpl) return;
      setTemplateId(tpl.id);
      setCode(tpl.code);
      setFrames([]);
      setError(null);
      setShareState("idle");
      if (window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
      triggerCompile(tpl.code);
    },
    [triggerCompile]
  );

  const handleReset = useCallback(() => {
    const tpl = findTemplateById(templateId) ?? DEFAULT_TEMPLATE;
    setTemplateId(tpl.id);
    setCode(tpl.code);
    setFrames([]);
    setError(null);
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    triggerCompile(tpl.code);
  }, [templateId, triggerCompile]);

  const handleRunNow = useCallback(() => {
    triggerCompile(latestCodeRef.current);
  }, [triggerCompile]);

  const handleShareUrl = useCallback(async () => {
    try {
      const hash = await encodeCodeToHash(latestCodeRef.current);
      window.history.replaceState(null, "", hash);
      const shareHref = window.location.href;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(shareHref);
      }
      setShareState("copied");
    } catch {
      setShareState("error");
    } finally {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
      shareTimerRef.current = window.setTimeout(() => {
        setShareState("idle");
      }, 2200);
    }
  }, []);

  const activeTemplate = findTemplateById(templateId);

  return (
    <div className={styles.shell}>
      <div className={styles.toolbar} role="toolbar" aria-label="Playground controls">
        <div className={styles.toolbarLeft}>
          <span className={styles.brandBadge}>
            <span className={styles.brandDot} aria-hidden="true" />
            TSX Playground
          </span>

          <label className={styles.templateSelectWrap}>
            <span className={styles.templateLabel}>Template</span>
            <select
              id="playground-template-select"
              className={styles.templateSelect}
              value={templateId}
              onChange={handleTemplateChange}
              aria-label="Choose starter template"
            >
              {templateId === "custom" && <option value="custom">Custom (Shared URL)</option>}
              {PLAYGROUND_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.label} — {tpl.badge}
                </option>
              ))}
            </select>
          </label>

          {activeTemplate && (
            <span className={styles.templateHint}>{activeTemplate.description}</span>
          )}
        </div>

        <div className={styles.toolbarRight}>
          <button
            id="playground-run-btn"
            type="button"
            className={styles.runButton}
            onClick={handleRunNow}
            title="Compile and hot-reload preview (Cmd/Ctrl + Enter)"
          >
            <span>▶ Run</span>
            <span className={styles.kbdHint} aria-hidden="true">
              ⌘↵
            </span>
          </button>

          <button
            id="playground-share-btn"
            type="button"
            className={
              shareState === "copied"
                ? `${styles.toolButton} ${styles.toolButtonSuccess}`
                : styles.toolButton
            }
            onClick={handleShareUrl}
          >
            {shareState === "copied"
              ? "✓ Link Copied"
              : shareState === "error"
                ? "URL Updated"
                : "Share URL"}
          </button>

          <button
            id="playground-reset-btn"
            type="button"
            className={styles.toolButton}
            onClick={handleReset}
          >
            Reset
          </button>
        </div>
      </div>

      <div className={styles.workspace}>
        <section className={styles.editorPane} aria-label="TSX Code Editor">
          <div className={styles.paneHeader}>
            <span className={styles.fileTab}>
              <span className={styles.fileDot} aria-hidden="true" />
              playground.tsx
            </span>
            <span
              className={
                status === "ready"
                  ? `${styles.compileState} ${styles.compileStateOk}`
                  : status === "error"
                    ? `${styles.compileState} ${styles.compileStateErr}`
                    : `${styles.compileState} ${styles.compileStateBusy}`
              }
              data-testid="playground-compile-status"
            >
              {status === "booting"
                ? "Loading esbuild-wasm…"
                : status === "compiling"
                  ? "Compiling…"
                  : status === "error"
                    ? "Compile error"
                    : compileMs !== null
                      ? `Compiled in ${compileMs} ms`
                      : "Ready"}
            </span>
          </div>

          <CodeEditor
            key={templateId}
            value={code}
            onChange={handleCodeChange}
            onRun={handleRunNow}
            errorLine={error?.line}
          />

          {error && (
            <div
              className={styles.errorBanner}
              role="alert"
              data-testid="playground-error-banner"
            >
              <div className={styles.errorHeader}>
                <span className={styles.errorTitle}>
                  <span>{stageLabel(error.stage)}</span>
                  {error.line !== undefined && (
                    <span className={styles.errorLoc}>
                      Line {error.line}
                      {error.column !== undefined ? `, Col ${error.column}` : ""}
                    </span>
                  )}
                </span>
                <span className={styles.errorPreserved}>
                  Previous working preview preserved
                </span>
              </div>
              <pre className={styles.errorMessage}>{error.message}</pre>
            </div>
          )}
        </section>

        <section className={styles.previewPane} aria-label="Live Preview and Wire Telemetry">
          <div className={`${styles.paneHeader} ${styles.paneHeaderLight}`}>
            <span className={styles.previewTitle}>Live Preview</span>
            <span className={styles.previewMeta}>
              liveviewjs/wasm · phoenix_live_view 1.2.18
            </span>
          </div>

          <div className={styles.previewFrameWrap}>
            <iframe
              ref={iframeRef}
              id="playground-preview-iframe"
              title="LiveViewJS Playground live preview"
              src="/playground/preview.html"
              className={styles.previewIframe}
              onLoad={() => {
                try {
                  iframeRef.current?.contentWindow?.postMessage(
                    { type: "playground:ping" },
                    window.location.origin
                  );
                } catch {
                  // Ignore
                }
              }}
            />
          </div>

          <WireTelemetryBar
            frames={frames}
            connected={connected}
            compileMs={compileMs}
            staticHoisted={staticHoisted}
            onClear={() => setFrames([])}
          />
        </section>
      </div>
    </div>
  );
}

export default function PlaygroundPage(): JSX.Element {
  return (
    <Layout
      title="TSX Playground"
      description="Edit and run LiveViewJS TSX apps 100% in your browser with esbuild-wasm, live static hoisting, and real WebSocket wire diff telemetry."
      noFooter
    >
      <PlaygroundWorkspace />
    </Layout>
  );
}
