import React, { useEffect, useRef, useState } from "react";
import Link from "@docusaurus/Link";
import CodeSnippet from "./CodeSnippet";
import styles from "../../pages/index.module.css";

type ShapeId = "circle" | "triangle" | "square";

interface ShapePos {
  x: number;
  y: number;
}

type ShapePositions = Record<ShapeId, ShapePos>;

interface ClientPaneSpec {
  id: number;
  label: string;
  color: string;
  ownShape: ShapeId;
}

const CLIENT_PANES: readonly ClientPaneSpec[] = [
  { id: 1, label: "Client 1", color: "#0cafba", ownShape: "circle" },
  { id: 2, label: "Client 2", color: "#f59e0b", ownShape: "triangle" },
  { id: 3, label: "Client 3", color: "#a855f7", ownShape: "square" },
];

const INITIAL_POSITIONS: ShapePositions = {
  circle: { x: 0.24, y: 0.42 },
  triangle: { x: 0.56, y: 0.66 },
  square: { x: 0.78, y: 0.34 },
};

const PUBSUB_SNIPPET = `mount(socket) {
  socket.subscribe("canvas:lobby");
},
handleEvent(event, socket) {
  if (event.type === "shape:move") {
    socket.pubSub.broadcast("canvas:lobby", event);
  }
},
handleInfo(info, socket) {
  const { shapes } = socket.context;
  socket.assign({
    shapes: { ...shapes, [info.id]: info.pos },
  });
}`;

function clamp01(value: number): number {
  return Math.max(0.11, Math.min(0.89, value));
}

function ShapeSvg({ id, isOwn }: { id: ShapeId; isOwn: boolean }): JSX.Element {
  if (id === "circle") {
    return (
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        {isOwn ? (
          <circle cx="18" cy="18" r="16" fill="none" stroke="rgba(12,175,186,0.55)" strokeWidth="2" strokeDasharray="3 2" />
        ) : null}
        <circle cx="18" cy="18" r="11" fill="#0cafba" stroke="#99f6e4" strokeWidth="1.5" />
      </svg>
    );
  }
  if (id === "triangle") {
    return (
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        {isOwn ? (
          <circle cx="18" cy="19" r="16" fill="none" stroke="rgba(245,158,11,0.55)" strokeWidth="2" strokeDasharray="3 2" />
        ) : null}
        <polygon points="18,6 30,28 6,28" fill="#f59e0b" stroke="#fde68a" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
      {isOwn ? (
        <circle cx="18" cy="18" r="16" fill="none" stroke="rgba(168,85,247,0.55)" strokeWidth="2" strokeDasharray="3 2" />
      ) : null}
      <rect x="8" y="8" width="20" height="20" rx="2" fill="#a855f7" stroke="#e9d5ff" strokeWidth="1.5" />
    </svg>
  );
}

export default function MultiplayerSection(): JSX.Element {
  const [positions, setPositions] = useState<ShapePositions>(INITIAL_POSITIONS);
  const [lastEvent, setLastEvent] = useState('idle · 0 B broadcast');
  const draggingRef = useRef<{ paneId: number; shapeId: ShapeId } | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("lv-home-multiplayer");
    channelRef.current = ch;
    ch.onmessage = (evt: MessageEvent<{ shapeId: ShapeId; pos: ShapePos }>) => {
      if (evt.data?.shapeId && evt.data?.pos) {
        setPositions((prev) => ({ ...prev, [evt.data.shapeId]: evt.data.pos }));
        setLastEvent(`shape:move (${evt.data.shapeId}) · 52 B → 3 clients`);
      }
    };
    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, []);

  const broadcastMove = (shapeId: ShapeId, pos: ShapePos) => {
    const rounded = {
      x: Number(clamp01(pos.x).toFixed(3)),
      y: Number(clamp01(pos.y).toFixed(3)),
    };
    setPositions((prev) => ({ ...prev, [shapeId]: rounded }));
    setLastEvent(`shape:move (${shapeId}) · 52 B → 3 clients`);
    channelRef.current?.postMessage({ shapeId, pos: rounded });
  };

  const handlePointerMove = (paneId: number, e: React.PointerEvent<HTMLDivElement>) => {
    const active = draggingRef.current;
    if (!active || active.paneId !== paneId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    broadcastMove(active.shapeId, {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    });
  };

  const handlePointerUp = () => {
    draggingRef.current = null;
  };

  const handleReset = () => {
    setPositions(INITIAL_POSITIONS);
    setLastEvent("shape:reset · 64 B → 3 clients");
    (["circle", "triangle", "square"] as const).forEach((id) => {
      channelRef.current?.postMessage({ shapeId: id, pos: INITIAL_POSITIONS[id] });
    });
  };

  return (
    <section id="multiplayer" className={styles.editorialSection}>
      <div className={`${styles.container} ${styles.editorialGrid}`}>
        <div className={styles.rail}>
          <h2 className={styles.railTitle}>MULTIPLAYER</h2>
          <p className={styles.railCopy}>
            Sync state across every connected browser in three lines of PubSub. No external
            realtime service needed.
          </p>
          <Link
            className={styles.railLink}
            to="pathname:///examples/showcase/presence-room/"
            target="_self"
          >
            presence arena ↗
          </Link>
        </div>

        <div className={styles.stage}>
          <p className={styles.microPrompt}>
            <span className={styles.promptCaret}>▸</span>
            drag any shape inside any client pane.
          </p>

          <div className={styles.mpTelemetry}>
            <span>
              topic: <code className={styles.inlineCode}>&quot;canvas:lobby&quot;</code> ·{" "}
              {lastEvent}
            </span>
            <button type="button" className={styles.stageActionBtn} onClick={handleReset} style={{ marginBottom: 0 }}>
              reset positions
            </button>
          </div>

          <div className={styles.mpGrid} data-testid="multiplayer-grid">
            {CLIENT_PANES.map((pane) => (
              <div
                key={pane.id}
                className={styles.mpPane}
                style={{ borderColor: pane.color }}
                data-testid={`mp-pane-${pane.id}`}
              >
                <div className={styles.mpPaneHeader}>
                  <span style={{ color: pane.color }}>{pane.label}</span>
                  <span className={styles.hatchSub}>{pane.ownShape}</span>
                </div>
                <div
                  className={styles.mpCanvas}
                  data-testid={`mp-canvas-${pane.id}`}
                  onPointerMove={(e) => handlePointerMove(pane.id, e)}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                >
                  {(["circle", "triangle", "square"] as const).map((shapeId) => {
                    const pos = positions[shapeId];
                    const xPct = (pos.x * 100).toFixed(1);
                    const yPct = (pos.y * 100).toFixed(1);
                    return (
                      <button
                        key={shapeId}
                        type="button"
                        className={styles.mpShapeBtn}
                        style={{ left: `${xPct}%`, top: `${yPct}%` }}
                        data-testid={`mp-shape-${pane.id}-${shapeId}`}
                        data-x={xPct}
                        data-y={yPct}
                        aria-label={`Drag ${shapeId} in ${pane.label}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          draggingRef.current = { paneId: pane.id, shapeId };
                          e.currentTarget.parentElement?.setPointerCapture?.(e.pointerId);
                        }}
                      >
                        <ShapeSvg id={shapeId} isOwn={pane.ownShape === shapeId} />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <CodeSnippet title="canvas.tsx" rightNote="built-in PubSub" code={PUBSUB_SNIPPET} />
        </div>
      </div>
    </section>
  );
}
