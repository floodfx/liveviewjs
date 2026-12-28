import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "@docusaurus/Link";
import CodeSnippet from "./CodeSnippet";
import styles from "../../pages/index.module.css";

type DeployTargetId = "cloudflare" | "wasm" | "node" | "bun";

interface DeployTargetSpec {
  id: DeployTargetId;
  label: string;
  command: string;
  note: string;
  filename: string;
  code: string;
}

const DEPLOY_TARGETS: readonly DeployTargetSpec[] = [
  {
    id: "cloudflare",
    label: "CLOUDFLARE",
    command:
      "npx create-liveviewjs -r workerd --install my-app && cd my-app && npm run build && npx wrangler deploy",
    note: "Stateful edge WebSockets backed by Cloudflare Durable Objects.",
    filename: "app/worker.ts",
    code: `import {
  createWorkerdDurableObjectClass,
  routeWorkerdToDurableObject,
} from "liveviewjs/workerd";
import { createAppHandler, handleStaticAssets } from "./handler";

export const LiveViewRoom =
  createWorkerdDurableObjectClass(
    (_s, env) => createAppHandler(env?.SESSION_SECRET ?? "dev"),
    { onFallback: handleStaticAssets }
  );

export default {
  fetch: (req, env) =>
    routeWorkerdToDurableObject(req, env.LIVEVIEW_ROOM, "default"),
};`,
  },
  {
    id: "wasm",
    label: "STATIC WASM",
    command: "npx create-liveviewjs -r wasm --install my-app && cd my-app && npm run build",
    note: "Pre-renders static HTML and runs the LiveView engine inside a browser Web Worker. Every interactive demo on this site runs with zero backend servers.",
    filename: "app/worker.ts",
    code: `import {
  BroadcastChannelPubSub,
  createWasmWorkerHost,
} from "liveviewjs/wasm";
import { createAppHandler } from "./handler";

const handler = createAppHandler("wasm-secret", {
  pubSub: new BroadcastChannelPubSub(),
});

createWasmWorkerHost({ handler });`,
  },
  {
    id: "node",
    label: "NODE.JS",
    command: "npx create-liveviewjs -r node --install my-app && cd my-app && npm start",
    note: "Production HTTP + WebSocket server with optional RedisPubSub for horizontal scale.",
    filename: "app/server.ts",
    code: `import process from "node:process";
import { serveNode } from "liveviewjs/node";
import { createAppHandler, handleStaticAssets } from "./handler";

const handler = createAppHandler(
  process.env.SESSION_SECRET ?? "dev-secret"
);

serveNode(handler, {
  port: Number.parseInt(process.env.PORT ?? "3000", 10),
  onFallback: handleStaticAssets,
});`,
  },
  {
    id: "bun",
    label: "BUN",
    command: "npx create-liveviewjs -r bun --install my-app && cd my-app && npm start",
    note: "Runs natively on Bun.serve WebSockets with 6.1 µs p50 counter diffs.",
    filename: "app/server.ts",
    code: `import process from "node:process";
import { serveBun } from "liveviewjs/bun";
import { createAppHandler, handleStaticAssets } from "./handler";

const handler = createAppHandler(
  process.env.SESSION_SECRET ?? "dev-secret"
);

serveBun(handler, {
  port: Number.parseInt(process.env.PORT ?? "3000", 10),
  onFallback: handleStaticAssets,
});`,
  },
];

export default function DeployAnywhereSection(): JSX.Element {
  const baseId = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const active = DEPLOY_TARGETS[activeIndex];

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard?.writeText(active.command);
      setCopied(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }, [active.command]);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const count = DEPLOY_TARGETS.length;
    let next = activeIndex;
    if (event.key === "ArrowRight") next = (activeIndex + 1) % count;
    else if (event.key === "ArrowLeft") next = (activeIndex - 1 + count) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else return;
    event.preventDefault();
    setActiveIndex(next);
    setCopied(false);
    tabRefs.current[next]?.focus();
  };

  return (
    <section id="deploy-anywhere" className={styles.editorialSection}>
      <div className={`${styles.container} ${styles.editorialGrid}`}>
        <div className={styles.rail}>
          <h2 className={styles.railTitle}>DEPLOY ANYWHERE</h2>
          <p className={styles.railCopy}>
            Compile to a zero-backend static site via WebAssembly, or deploy one codebase to
            Cloudflare Workers, Node.js, or Bun.
          </p>
          <Link className={styles.railLink} to="/docs/overview/runtimes">
            runtimes guide ↗
          </Link>
        </div>

        <div className={styles.stage}>
          <div className={styles.stageBar}>
            <div
              className={styles.underlineTabs}
              role="tablist"
              aria-label="Deployment targets"
              onKeyDown={handleTabKeyDown}
            >
              {DEPLOY_TARGETS.map((target, index) => (
                <button
                  key={target.id}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  id={`${baseId}-tab-${target.id}`}
                  type="button"
                  role="tab"
                  aria-selected={index === activeIndex}
                  tabIndex={index === activeIndex ? 0 : -1}
                  className={styles.underlineTab}
                  onClick={() => {
                    setActiveIndex(index);
                    setCopied(false);
                  }}
                >
                  {target.label}
                </button>
              ))}
            </div>
          </div>

          <div role="tabpanel" aria-labelledby={`${baseId}-tab-${active.id}`}>
            <div className={styles.deployCmdBar}>
              <span className={styles.commandPrompt} aria-hidden="true">
                $
              </span>
              <code className={styles.commandText}>{active.command}</code>
              <button
                type="button"
                className={styles.copyButton}
                onClick={handleCopy}
                data-copied={copied ? "" : undefined}
              >
                {copied ? "copied" : "copy"}
              </button>
            </div>

            <p className={styles.deployNote}>{active.note}</p>

            <CodeSnippet
              title={active.filename}
              rightNote={active.label}
              code={active.code}
              language="typescript"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
