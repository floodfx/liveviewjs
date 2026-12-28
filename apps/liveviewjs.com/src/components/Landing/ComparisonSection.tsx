import React from "react";
import CodeBlock from "@theme/CodeBlock";
import styles from "../../pages/index.module.css";

const SPA_API_ROUTE_CODE = `let count = 0;

export async function GET() {
  return Response.json({ count });
}

export async function POST(req: Request) {
  const { delta } = await req.json();
  count += Number(delta ?? 1);
  return Response.json({ count });
}`;

const SPA_CLIENT_CODE = `"use client";
import { useEffect, useState } from "react";

export function Counter() {
  const [count, setCount] = useState<number | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    fetch("/api/counter")
      .then((r) => r.json())
      .then((d) => setCount(d.count));
  }, []);

  async function step(delta: number) {
    setPending(true);
    const prev = count ?? 0;
    setCount(prev + delta);
    try {
      const res = await fetch("/api/counter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ delta }),
      });
      setCount((await res.json()).count);
    } catch {
      setCount(prev);
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <output>{count ?? "..."}</output>
      <button disabled={pending} onClick={() => step(1)}>+1</button>
    </div>
  );
}`;

const LIVEVIEW_SINGLE_FILE_CODE = `import { createLiveView } from "liveviewjs";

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

export default function ComparisonSection(): JSX.Element {
  return (
    <section className={`${styles.section} ${styles.sectionSubtle}`}>
      <div className={styles.container}>
        <div className={styles.sectionHeader}>
          <h2 id="why-liveviewjs" className={styles.sectionTitle}>
            One file. Not an API and an SPA.
          </h2>
        </div>

        <div className={styles.comparisonGrid}>
          <div className={styles.codeCard}>
            <div className={styles.codeCardHeader}>
              <h3 className={styles.codeCardTitle}>Next.js</h3>
              <span className={styles.badgeMuted}>2 files</span>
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
              <h3 className={styles.codeCardTitle}>LiveViewJS</h3>
              <div className={styles.badgeGroup}>
                <span className={styles.badgeAccent}>1 file</span>
                <span className={styles.badgeAccent}>93 B reply</span>
              </div>
            </div>
            <div className={styles.codeCardBody}>
              <CodeBlock language="tsx" title="CounterLiveView.tsx">
                {LIVEVIEW_SINGLE_FILE_CODE}
              </CodeBlock>
              <div className={styles.wireCallout}>
                <code className={styles.wireCalloutCode}>
                  {`["1","5201","lv:phx-bench-view","phx_reply",{"status":"ok","response":{"diff":{"0":"5200"}}}]`}
                </code>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
