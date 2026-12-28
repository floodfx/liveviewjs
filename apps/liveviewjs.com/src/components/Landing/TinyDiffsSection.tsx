import React, { useMemo, useRef, useState } from "react";
import Link from "@docusaurus/Link";
import CodeSnippet from "./CodeSnippet";
import styles from "../../pages/index.module.css";

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

interface WireExchange {
  id: number;
  ref: string;
  label: string;
  upBytes: number;
  upPayload: string;
  downBytes: number;
  downPayload: string;
}

type FilterMode = "all" | "active" | "done";

const INITIAL_TODOS: TodoItem[] = [
  { id: "1", text: "Ship checkout page", done: true },
  { id: "2", text: "Remove REST boilerplate", done: false },
  { id: "3", text: "Add team presence", done: false },
  { id: "4", text: "Deploy to Cloudflare", done: false },
];

const INITIAL_EXCHANGES: WireExchange[] = [
  {
    id: 1,
    ref: "1",
    label: 'phx_join "/todos"',
    upBytes: 64,
    upPayload: '["4","1","lv:todos","phx_join",{"url":"/todos"}]',
    downBytes: 284,
    downPayload:
      '["4","1","lv:todos","phx_reply",{"status":"ok","response":{"rendered":{"s":["<ul id=\\"todos\\">",...]}}}]',
  },
];

const TODO_CODE = `export default createLiveView({
  mount(socket) {
    socket.assign({ todos: initial, filter: "all" });
  },
  handleEvent(event, socket) {
    if (event.type === "toggle") {
      const todos = socket.context.todos.map((t) =>
        t.id === event.id ? { ...t, done: !t.done } : t
      );
      socket.assign({ todos });
    }
  },
  render: ({ todos }) => (
    <ul>
      {todos.map((t) => (
        <li key={t.id}>
          <input
            type="checkbox"
            checked={t.done}
            phx-click="toggle"
            phx-value-id={t.id}
          />
          {t.text}
        </li>
      ))}
    </ul>
  ),
});`;

function byteLen(str: string): number {
  return new TextEncoder().encode(str).byteLength;
}

export default function TinyDiffsSection(): JSX.Element {
  const [todos, setTodos] = useState<TodoItem[]>(INITIAL_TODOS);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [draft, setDraft] = useState("");
  const [exchanges, setExchanges] = useState<WireExchange[]>(INITIAL_EXCHANGES);
  const [lvBytes, setLvBytes] = useState(348);
  const seqRef = useRef(2);

  const visibleTodos = useMemo(() => {
    if (filter === "active") return todos.filter((t) => !t.done);
    if (filter === "done") return todos.filter((t) => t.done);
    return todos;
  }, [todos, filter]);

  const remaining = todos.filter((t) => !t.done).length;

  const pushExchange = (ref: string, label: string, upPayload: string, downPayload: string) => {
    const upBytes = byteLen(upPayload);
    const downBytes = byteLen(downPayload);
    const id = seqRef.current;
    seqRef.current += 1;
    setExchanges((prev) =>
      [{ id, ref, label, upBytes, upPayload, downBytes, downPayload }, ...prev].slice(0, 8)
    );
    setLvBytes((b) => b + upBytes + downBytes);
  };

  const handleToggle = (id: string) => {
    const next = todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
    const toggled = next.find((t) => t.id === id);
    setTodos(next);
    const leftCount = next.filter((t) => !t.done).length;
    const ref = String(seqRef.current);
    const upStr = JSON.stringify([
      "4",
      ref,
      "lv:todos",
      "event",
      { type: "click", event: "toggle", value: { id } },
    ]);
    const downStr = JSON.stringify([
      "4",
      ref,
      "lv:todos",
      "phx_reply",
      {
        status: "ok",
        response: {
          diff: {
            1: { k: { [id]: { 0: toggled?.done ? "line-through" : "" } } },
            2: `${leftCount} left`,
          },
        },
      },
    ]);
    pushExchange(ref, `click "toggle" (#${id})`, upStr, downStr);
  };

  const handleAdd = (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const newId = String(Date.now()).slice(-4);
    const next = [...todos, { id: newId, text, done: false }];
    setTodos(next);
    setDraft("");
    const ref = String(seqRef.current);
    const upStr = JSON.stringify([
      "4",
      ref,
      "lv:todos",
      "event",
      { type: "form", event: "add", value: { text } },
    ]);
    const downStr = JSON.stringify([
      "4",
      ref,
      "lv:todos",
      "phx_reply",
      {
        status: "ok",
        response: {
          diff: {
            1: { k: { [newId]: { 1: text }, kc: next.length } },
            2: `${next.filter((t) => !t.done).length} left`,
          },
        },
      },
    ]);
    pushExchange(ref, 'form "add"', upStr, downStr);
  };

  const handleDelete = (id: string) => {
    const next = todos.filter((t) => t.id !== id);
    setTodos(next);
    const ref = String(seqRef.current);
    const upStr = JSON.stringify([
      "4",
      ref,
      "lv:todos",
      "event",
      { type: "click", event: "delete", value: { id } },
    ]);
    const downStr = JSON.stringify([
      "4",
      ref,
      "lv:todos",
      "phx_reply",
      {
        status: "ok",
        response: {
          diff: {
            1: { k: { kc: next.length } },
            2: `${next.filter((t) => !t.done).length} left`,
          },
        },
      },
    ]);
    pushExchange(ref, `click "delete" (#${id})`, upStr, downStr);
  };

  const handleFilter = (nextFilter: FilterMode) => {
    setFilter(nextFilter);
    const ref = String(seqRef.current);
    const visible =
      nextFilter === "active"
        ? todos.filter((t) => !t.done)
        : nextFilter === "done"
        ? todos.filter((t) => t.done)
        : todos;
    const upStr = JSON.stringify([
      "4",
      ref,
      "lv:todos",
      "event",
      { type: "click", event: "filter", value: { filter: nextFilter } },
    ]);
    const downStr = JSON.stringify([
      "4",
      ref,
      "lv:todos",
      "phx_reply",
      {
        status: "ok",
        response: {
          diff: {
            1: { k: { kc: visible.length } },
            3: nextFilter,
          },
        },
      },
    ]);
    pushExchange(ref, `click "filter" (${nextFilter})`, upStr, downStr);
  };

  const latestRoundTrip = exchanges[0] ? exchanges[0].upBytes + exchanges[0].downBytes : 0;

  return (
    <section id="tiny-diffs" className={styles.editorialSection}>
      <div className={`${styles.container} ${styles.editorialGrid}`}>
        <div className={styles.rail}>
          <h2 className={styles.railTitle}>TINY DIFFS</h2>
          <p className={styles.railCopy}>
            No REST routes, GraphQL schemas, or client auth token plumbing. Events go up and tiny
            diffs come back automatically.
          </p>
          <Link className={styles.railLink} to="pathname:///examples/showcase/todos/" target="_self">
            full TodoMVC ↗
          </Link>
        </div>

        <div className={styles.stage}>
          <p className={styles.microPrompt}>
            <span className={styles.promptCaret}>▸</span>
            check off a todo, add a task, or switch filters.
          </p>

          <div className={styles.splitStage}>
            <div className={styles.panelPane}>
              <div className={styles.paneLabelRow}>
                <span>Todo UI</span>
                <span>{remaining} left</span>
              </div>

              <form className={styles.todoForm} onSubmit={handleAdd}>
                <input
                  type="text"
                  className={styles.darkInput}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Add a task..."
                  aria-label="New todo task"
                />
                <button type="submit" className={styles.primaryBtn}>
                  Add
                </button>
              </form>

              <ul className={styles.todoList} data-testid="tiny-diffs-todos">
                {visibleTodos.map((item) => (
                  <li key={item.id} className={styles.todoItem}>
                    <input
                      type="checkbox"
                      className={styles.todoCheck}
                      checked={item.done}
                      onChange={() => handleToggle(item.id)}
                      aria-label={`Toggle ${item.text}`}
                    />
                    <span className={item.done ? styles.todoTextDone : styles.todoText}>
                      {item.text}
                    </span>
                    <button
                      type="button"
                      className={styles.todoDelete}
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Delete ${item.text}`}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>

              <div className={styles.todoFooter}>
                <span>Filter:</span>
                <div className={styles.filterGroup} role="group" aria-label="Filter todos">
                  {(["all", "active", "done"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={styles.filterBtn}
                      aria-pressed={filter === mode}
                      onClick={() => handleFilter(mode)}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={styles.terminalPane}>
              <div className={styles.paneLabelRow}>
                <span>Live Wire Tape</span>
                <span>
                  {exchanges.length} coupled {exchanges.length === 1 ? "pair" : "pairs"}
                </span>
              </div>

              <div className={styles.wireStatsBar} data-testid="wire-stats-bar">
                <span className={styles.wireStatAccent}>
                  Running total ({exchanges.length}{" "}
                  {exchanges.length === 1 ? "exchange" : "exchanges"}):{" "}
                  {lvBytes.toLocaleString("en-US")} B
                </span>
                <span className={styles.wireStatMuted}>
                  Last round-trip: {latestRoundTrip.toLocaleString("en-US")} B
                </span>
              </div>

              <div className={styles.wireTape} data-testid="wire-tape" aria-live="polite">
                {exchanges.map((ex, idx) => (
                  <div
                    key={ex.id}
                    className={idx === 0 ? styles.wireExchangeLatest : styles.wireExchange}
                    data-testid={`wire-exchange-${ex.ref}`}
                  >
                    <div className={styles.wireExchangeHead}>
                      <span className={styles.wireRefBadge}>
                        ref #{ex.ref} · {ex.label}
                      </span>
                      <span className={styles.wireStatMuted}>
                        {(ex.upBytes + ex.downBytes).toLocaleString("en-US")} B total
                      </span>
                    </div>

                    <div className={styles.wireExchangeLegs}>
                      <div className={styles.wireLeg}>
                        <div className={styles.wireEntryMeta}>
                          <span className={styles.wireDirOut}>↑ event</span>
                          <span className={styles.wireStatMuted}>{ex.upBytes} B</span>
                        </div>
                        <pre className={styles.wirePayload}>{ex.upPayload}</pre>
                      </div>

                      <div className={styles.wireLeg}>
                        <div className={styles.wireEntryMeta}>
                          <span className={styles.wireDirIn}>↳ ↓ diff</span>
                          <span className={styles.wireStatMuted}>{ex.downBytes} B</span>
                        </div>
                        <pre className={styles.wirePayload}>{ex.downPayload}</pre>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <CodeSnippet title="todos.tsx" rightNote="zero fetch(), zero API route" code={TODO_CODE} />
        </div>
      </div>
    </section>
  );
}
