import React from "react";
import CodeBlock from "@theme/CodeBlock";
import styles from "../../pages/index.module.css";

const SPA_API_ROUTE_CODE = `// 1. app/api/counter/route.ts
let count = 0;

export async function GET() {
  return Response.json({ count });
}

export async function POST(req: Request) {
  const { delta } = await req.json();
  count += Number(delta ?? 1);
  return Response.json({ count });
}`;

const SPA_CLIENT_CODE = `// 2. components/Counter.tsx ("use client")
import { useEffect, useState } from "react";

export function Counter() {
  const [count, setCount] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/counter")
      .then((r) => r.json())
      .then((d) => setCount(d.count))
      .catch(() => setError("Failed to load"));
  }, []);

  async function step(delta: number) {
    setPending(true);
    setError(null);
    const prev = count ?? 0;
    setCount(prev + delta); // manual optimistic state
    try {
      const res = await fetch("/api/counter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ delta }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setCount(data.count);
    } catch {
      setCount(prev);
      setError("Sync failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      {error && <p role="alert">{error}</p>}
      <output>{count ?? "Loading..."}</output>
      <button disabled={pending} onClick={() => step(1)}>+1</button>
    </div>
  );
}`;

const LIVEVIEW_SINGLE_FILE_CODE = `// CounterLiveView.tsx — SSR + WebSocket diffs in 1 file
import { createLiveView } from "liveviewjs";

interface Context {
  count: number;
}

type Events = { type: "step"; delta?: string } | { type: "reset" };

export const CounterLiveView = createLiveView<Context, Events>({
  mount(socket) {
    socket.assign({ count: 0 });
  },

  handleEvent(event, socket) {
    if (event.type === "step") {
      const delta = Number.parseInt(event.delta ?? "1", 10);
      socket.assign({ count: socket.context.count + delta });
    } else if (event.type === "reset") {
      socket.assign({ count: 0 });
    }
  },

  render({ count }) {
    return (
      <section>
        <output>{count}</output>
        <button type="button" phx-click="step" phx-value-delta="1">
          +1
        </button>
        <button type="button" phx-click="reset">
          Reset
        </button>
      </section>
    );
  },
});`;

const SUMMARY_POINTS = [
  {
    title: "No REST or GraphQL glue",
    body: "DOM events bind straight to typed server handlers — no route boilerplate, serialization layer, or client cache invalidation.",
  },
  {
    title: "Fixed 46 KB client runtime",
    body: "Ship the same 46 KB gzipped Phoenix LiveView client whether your app has 3 interactive views or 300.",
  },
  {
    title: "Instant SSR + live diffs",
    body: "First load is crisp server-rendered HTML; every click streams only changed dynamic slots over WebSockets.",
  },
] as const;

export default function ComparisonSection(): JSX.Element {
  return (
    <section className={`${styles.section} ${styles.sectionSubtle}`} aria-labelledby="why-liveviewjs">
      <div className={styles.container}>
        <div className={styles.sectionHeader}>
          <span className={styles.eyebrow}>Why LiveViewJS?</span>
          <h2 id="why-liveviewjs" className={styles.sectionTitle}>
            One typed TSX file instead of an API layer and client state machine.
          </h2>
          <p className={styles.sectionSubtitle}>
            Keep your state, business logic, and HTML rendering together on the server. When a user
            clicks, LiveViewJS computes a minimal wire diff and patches only the changed DOM nodes.
          </p>
        </div>

        <div className={styles.comparisonGrid}>
          <div className={styles.codeCard}>
            <div className={styles.codeCardHeader}>
              <div className={styles.codeCardTitleGroup}>
                <span className={styles.codeCardTitle}>Traditional SPA / Next.js</span>
                <span className={styles.codeCardMeta}>2+ files · API route + client state</span>
              </div>
              <span className={styles.badgeMuted}>Multi-layer</span>
            </div>
            <div className={styles.codeCardBody}>
              <CodeBlock language="ts" title="app/api/counter/route.ts">
                {SPA_API_ROUTE_CODE}
              </CodeBlock>
              <CodeBlock language="tsx" title="components/Counter.tsx">
                {SPA_CLIENT_CODE}
              </CodeBlock>
            </div>
          </div>

          <div className={`${styles.codeCard} ${styles.codeCardFeatured}`}>
            <div className={styles.codeCardHeader}>
              <div className={styles.codeCardTitleGroup}>
                <span className={styles.codeCardTitle}>LiveViewJS — 1 File</span>
                <span className={styles.codeCardMeta}>
                  mount · handleEvent · render · 93 B WS diff
                </span>
              </div>
              <span className={styles.badgeAccent}>Single file</span>
            </div>
            <div className={styles.codeCardBody}>
              <CodeBlock language="tsx" title="CounterLiveView.tsx">
                {LIVEVIEW_SINGLE_FILE_CODE}
              </CodeBlock>
              <div className={styles.wireCallout}>
                <span className={styles.wireCalloutLabel}>Actual WebSocket reply frame (93 B)</span>
                <code className={styles.wireCalloutCode}>
                  {`["1","5201","lv:phx-bench-view","phx_reply",{"status":"ok","response":{"diff":{"0":"5200"}}}]`}
                </code>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.summaryStrip}>
          {SUMMARY_POINTS.map((item) => (
            <div key={item.title} className={styles.summaryItem}>
              <span className={styles.summaryCheck} aria-hidden="true">
                <svg
                  viewBox="0 0 16 16"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="3.5 8.5 6.5 11.5 12.5 4.5" />
                </svg>
              </span>
              <div>
                <h3 className={styles.summaryItemTitle}>{item.title}</h3>
                <p className={styles.summaryItemBody}>{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
