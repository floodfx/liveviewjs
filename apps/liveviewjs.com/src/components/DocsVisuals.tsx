import React from "react";
import styles from "./DocsVisuals.module.css";

export function LiveViewLoopDiagram(): JSX.Element {
  return (
    <div className={styles.diagramBox} role="region" aria-label="LiveView request and update loop">
      <div className={styles.diagramCaption}>How every LiveView works (4 steps)</div>
      <div className={styles.stepRow}>
        <div className={styles.stepCard}>
          <span className={styles.stepNum}>01 · HTTP GET</span>
          <span className={styles.stepTitle}>Instant HTML</span>
          <span className={styles.stepDesc}>
            Server renders full HTML on first load. Fast first paint and SEO-ready immediately.
          </span>
          <code className={styles.stepPayload}>&lt;h1&gt;Count: 0&lt;/h1&gt;</code>
        </div>

        <div className={styles.stepCard}>
          <span className={styles.stepNum}>02 · Upgrade</span>
          <span className={styles.stepTitle}>Persistent Socket</span>
          <span className={styles.stepDesc}>
            Browser opens a WebSocket (or Worker MessagePort in WASM mode) automatically.
          </span>
          <code className={styles.stepPayload}>phx_join → static tree</code>
        </div>

        <div className={styles.stepCard}>
          <span className={styles.stepNum}>03 · Interaction</span>
          <span className={styles.stepTitle}>Tiny Event Up</span>
          <span className={styles.stepDesc}>
            Clicks, form typing, and keys send compact event packets to handleEvent.
          </span>
          <code className={styles.stepPayload}>click: "increment"</code>
        </div>

        <div className={styles.stepCardAccent}>
          <span className={styles.stepNum}>04 · Patch</span>
          <span className={styles.stepTitle}>Tiny Diff Back</span>
          <span className={styles.stepDesc}>
            Only changed dynamic values cross the wire and patch the DOM in place.
          </span>
          <code className={styles.stepPayload}>{`diff: { 0: "1" }`}</code>
        </div>
      </div>

      <div className={styles.loopFooter}>
        <span>↻ Steps 03 and 04 repeat for every click, keystroke, or PubSub broadcast</span>
        <span>Server events (handleInfo) also push diffs anytime</span>
      </div>
    </div>
  );
}

export function SpaVsLiveViewDiagram(): JSX.Element {
  return (
    <div className={styles.diagramBox} role="region" aria-label="SPA vs LiveViewJS architecture">
      <div className={styles.diagramCaption}>Architecture comparison: two codebases vs one</div>
      <div className={styles.compareGrid}>
        <div className={styles.compareCol}>
          <div className={styles.compareHead}>
            <span className={styles.compareTitle}>Traditional SPA</span>
            <span className={styles.pillMuted}>2 codebases</span>
          </div>
          <div className={styles.stackNode}>
            <span>Client App (React / Vue / Svelte)</span>
            <span className={styles.stackSub}>Router, global store, query cache, form state</span>
          </div>
          <div className={styles.stackArrow}>↕ JSON / GraphQL / Auth tokens</div>
          <div className={styles.stackNode}>
            <span>Separate API Layer</span>
            <span className={styles.stackSub}>REST routes, DTOs, duplicated Zod schemas</span>
          </div>
          <div className={styles.stackArrow}>↕</div>
          <div className={styles.stackNode}>
            <span>Database &amp; Business Logic</span>
            <span className={styles.stackSub}>Queries, permissions, background jobs</span>
          </div>
        </div>

        <div className={styles.compareColHighlight}>
          <div className={styles.compareHead}>
            <span className={styles.compareTitle}>LiveViewJS</span>
            <span className={styles.pillTeal}>1 codebase</span>
          </div>
          <div className={styles.stackNodeTeal}>
            <span>Thin Browser Runtime (46 KB gzip fixed)</span>
            <span className={styles.stackSub}>Applies DOM diffs and forwards phx-* events</span>
          </div>
          <div className={styles.stackArrowTeal}>↕ Automatic WebSocket or MessagePort diffs</div>
          <div className={styles.stackNodeTeal}>
            <span>Single LiveView Module</span>
            <span className={styles.stackSub}>
              UI templates + event handlers + Zod validation + DB access in one place
            </span>
          </div>
          <div className={styles.stackArrowTeal}>↕</div>
          <div className={styles.stackNode}>
            <span>Database &amp; Realtime PubSub</span>
            <span className={styles.stackSub}>Zero REST glue, zero client state sync</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RuntimeChoiceGrid(): JSX.Element {
  return (
    <div className={styles.diagramBox} role="region" aria-label="Choosing a LiveViewJS runtime">
      <div className={styles.diagramCaption}>Pick your runtime (same LiveView code)</div>
      <div className={styles.compareGrid}>
        <div className={styles.compareColHighlight}>
          <div className={styles.compareHead}>
            <span className={styles.compareTitle}>Server Runtimes</span>
            <span className={styles.pillTeal}>network socket</span>
          </div>
          <div className={styles.badgeRow}>
            <code className={styles.pillMuted}>liveviewjs/node</code>
            <code className={styles.pillMuted}>liveviewjs/bun</code>
            <code className={styles.pillMuted}>liveviewjs/workerd</code>
          </div>
          <span className={styles.stepDesc}>
            Best when your app needs private secrets, server databases, or shared multiplayer rooms
            with automatic reconnect and form recovery.
          </span>
        </div>

        <div className={styles.compareCol}>
          <div className={styles.compareHead}>
            <span className={styles.compareTitle}>Zero-Server WASM</span>
            <span className={styles.pillAmber}>browser worker</span>
          </div>
          <div className={styles.badgeRow}>
            <code className={styles.pillMuted}>liveviewjs/wasm</code>
          </div>
          <span className={styles.stepDesc}>
            Runs the exact same engine inside a Web Worker with MessagePort channels and optional
            WASM SQLite. Ideal for static hosts, docs, and offline tools.
          </span>
        </div>
      </div>
    </div>
  );
}

export function FiveMethodsGrid(): JSX.Element {
  const methods = [
    {
      name: "mount",
      badge: "optional",
      required: false,
      trigger: "HTTP + WS join",
      desc: "Initialize socket context, subscribe to PubSub, configure uploads.",
    },
    {
      name: "handleParams",
      badge: "optional",
      required: false,
      trigger: "URL / query change",
      desc: "Read route params and query strings for deep-linkable state.",
    },
    {
      name: "handleEvent",
      badge: "optional",
      required: false,
      trigger: "User action",
      desc: "Respond to clicks, form changes, submits, and key presses.",
    },
    {
      name: "handleInfo",
      badge: "optional",
      required: false,
      trigger: "Server / PubSub",
      desc: "Handle internal messages, timers, and broadcasts from other clients.",
    },
    {
      name: "render",
      badge: "required",
      required: true,
      trigger: "After state change",
      desc: "Return TSX or html template from context; LiveViewJS diffs only changes.",
    },
  ];

  return (
    <div className={styles.diagramBox} role="region" aria-label="Five LiveView lifecycle methods">
      <div className={styles.diagramCaption}>The entire LiveView API is 5 methods</div>
      <div className={styles.methodsGrid}>
        {methods.map((m) => (
          <div key={m.name} className={m.required ? styles.methodCardRequired : styles.methodCard}>
            <div className={styles.methodHead}>
              <span className={styles.methodName}>{m.name}()</span>
              <span className={m.required ? styles.pillTeal : styles.pillMuted}>{m.badge}</span>
            </div>
            <span className={styles.methodTrigger}>{m.trigger}</span>
            <span className={styles.stepDesc}>{m.desc}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AsyncStateDiagram(): JSX.Element {
  return (
    <div className={styles.diagramBox} role="region" aria-label="AsyncResult state transitions">
      <div className={styles.diagramCaption}>AsyncResult&lt;T&gt; state machine</div>
      <div className={styles.stateFlow}>
        <div className={styles.stateNode}>
          <span>"idle"</span>
          <span className={styles.stateMeta}>ok: false</span>
        </div>
        <span className={styles.stateArrow}>assignAsync →</span>
        <div className={styles.stateNodeLoading}>
          <span>"loading"</span>
          <span className={styles.stateMeta}>result: undefined</span>
        </div>
        <span className={styles.stateArrow}>resolves →</span>
        <div className={styles.stateNodeOk}>
          <span>"ok"</span>
          <span className={styles.stateMeta}>ok: true, result: T</span>
        </div>
        <span className={styles.stateArrow}>refresh →</span>
        <div className={styles.stateNodeLoading}>
          <span>"reloading"</span>
          <span className={styles.stateMeta}>keeps prior T</span>
        </div>
      </div>

      <div className={styles.stateBranchRow}>
        <div className={styles.stateNodeFailed}>
          <span>"failed"</span>
          <span className={styles.stateMeta}>error: string (optional stale T)</span>
        </div>
        <span>← reject from loading or reloading</span>
        <span>·</span>
        <span>cancelAsync(): loading → idle, reloading → ok</span>
      </div>
    </div>
  );
}

export function SecurityFlowDiagram(): JSX.Element {
  return (
    <div className={styles.diagramBox} role="region" aria-label="CSRF and session flow">
      <div className={styles.diagramCaption}>CSRF &amp; session verification flow</div>
      <div className={styles.securityFlow}>
        <div className={styles.stepCard}>
          <span className={styles.stepNum}>01 · Initial HTML</span>
          <span className={styles.stepTitle}>Mint Token &amp; Session</span>
          <span className={styles.stepDesc}>
            Server embeds a CSRF meta tag and serializes session data via a signed JWT SerDe.
          </span>
          <code className={styles.stepPayload}>&lt;meta name="csrf-token"&gt;</code>
        </div>

        <div className={styles.stepCard}>
          <span className={styles.stepNum}>02 · WebSocket Join</span>
          <span className={styles.stepTitle}>Verify Origin + Token</span>
          <span className={styles.stepDesc}>
            Client sends the token on phx_join. Server validates it and exposes session in mount().
          </span>
          <code className={styles.stepPayload}>params: {`{ _csrf_token }`}</code>
        </div>

        <div className={styles.stepCardAccent}>
          <span className={styles.stepNum}>03 · Form Submit</span>
          <span className={styles.stepTitle}>Match _csrf_token</span>
          <span className={styles.stepDesc}>
            Form helpers inject a hidden _csrf_token. Mismatched tokens are rejected automatically.
          </span>
          <code className={styles.stepPayload}>hidden _csrf_token check</code>
        </div>
      </div>
    </div>
  );
}
