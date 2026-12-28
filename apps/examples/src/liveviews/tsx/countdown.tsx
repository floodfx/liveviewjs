import { createLiveView, type LiveViewSocket } from "liveviewjs";

export type CountdownStatus = "idle" | "running" | "paused" | "completed";

export interface CountdownContext {
  totalSeconds: number;
  remainingSeconds: number;
  status: CountdownStatus;
  customInput: string;
  customError?: string;
}

export type CountdownEvents =
  | { type: "select-preset"; seconds: string }
  | { type: "custom-change"; seconds?: string }
  | { type: "set-custom"; seconds?: string }
  | { type: "start" }
  | { type: "pause" }
  | { type: "reset" }
  | { type: "extend"; seconds: string };

export type CountdownInfos = { type: "tick" };

const PRESETS: ReadonlyArray<{ label: string; seconds: number }> = [
  { label: "10s", seconds: 10 },
  { label: "30s", seconds: 30 },
  { label: "1m", seconds: 60 },
  { label: "5m", seconds: 300 },
];

const RING_RADIUS = 88;
const RING_CIRCUMFERENCE = Number((2 * Math.PI * RING_RADIUS).toFixed(2));

const activeIntervals = new Map<string, ReturnType<typeof setInterval>>();

function clearCountdownInterval(socketId: string): void {
  const existing = activeIntervals.get(socketId);
  if (existing !== undefined) {
    clearInterval(existing);
    activeIntervals.delete(socketId);
  }
}

function startCountdownInterval(socket: LiveViewSocket<CountdownContext, CountdownInfos>): void {
  clearCountdownInterval(socket.id);
  if (!socket.connected) return;
  const handle = setInterval(() => {
    socket.sendInfo({ type: "tick" });
  }, 1000);
  activeIntervals.set(socket.id, handle);
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const tsxCountdownLiveView = createLiveView<
  CountdownContext,
  CountdownEvents,
  CountdownInfos
>({
  mount(socket) {
    socket.assign({
      totalSeconds: 30,
      remainingSeconds: 30,
      status: "idle",
      customInput: "45",
      customError: undefined,
    });
  },
  handleEvent(event, socket) {
    const ctx = socket.context;
    switch (event.type) {
      case "select-preset": {
        const secs = Number.parseInt(event.seconds, 10);
        if (!Number.isFinite(secs) || secs <= 0) return;
        clearCountdownInterval(socket.id);
        socket.assign({
          totalSeconds: secs,
          remainingSeconds: secs,
          status: "idle",
          customError: undefined,
        });
        break;
      }
      case "custom-change": {
        socket.assign({
          customInput: typeof event.seconds === "string" ? event.seconds : "",
          customError: undefined,
        });
        break;
      }
      case "set-custom": {
        const raw = typeof event.seconds === "string" ? event.seconds.trim() : ctx.customInput;
        const parsed = Number.parseInt(raw, 10);
        if (!Number.isFinite(parsed) || parsed < 1 || parsed > 3600) {
          socket.assign({
            customInput: raw,
            customError: "Enter a whole number between 1 and 3600 seconds.",
          });
          return;
        }
        clearCountdownInterval(socket.id);
        socket.assign({
          totalSeconds: parsed,
          remainingSeconds: parsed,
          status: "idle",
          customInput: String(parsed),
          customError: undefined,
        });
        break;
      }
      case "start": {
        if (ctx.status === "running") return;
        const remaining = ctx.remainingSeconds > 0 ? ctx.remainingSeconds : ctx.totalSeconds;
        socket.assign({
          remainingSeconds: remaining,
          status: "running",
        });
        startCountdownInterval(socket);
        break;
      }
      case "pause": {
        if (ctx.status !== "running") return;
        clearCountdownInterval(socket.id);
        socket.assign({ status: "paused" });
        break;
      }
      case "reset": {
        clearCountdownInterval(socket.id);
        socket.assign({
          remainingSeconds: ctx.totalSeconds,
          status: "idle",
        });
        break;
      }
      case "extend": {
        const delta = Number.parseInt(event.seconds, 10);
        if (!Number.isFinite(delta) || delta <= 0) return;
        const nextRemaining = Math.min(3600, ctx.remainingSeconds + delta);
        const nextTotal = Math.max(ctx.totalSeconds, nextRemaining);
        socket.assign({
          totalSeconds: nextTotal,
          remainingSeconds: nextRemaining,
          status: ctx.status === "completed" ? "paused" : ctx.status,
        });
        break;
      }
    }
  },
  handleInfo(info, socket) {
    if (info.type !== "tick") return;
    const ctx = socket.context;
    if (ctx.status !== "running") {
      clearCountdownInterval(socket.id);
      return;
    }
    const next = Math.max(0, ctx.remainingSeconds - 1);
    if (next === 0) {
      clearCountdownInterval(socket.id);
      socket.assign({
        remainingSeconds: 0,
        status: "completed",
      });
    } else {
      socket.assign({ remainingSeconds: next });
    }
  },
  terminate(id) {
    clearCountdownInterval(id);
  },
  render(ctx) {
    const progressRatio =
      ctx.totalSeconds > 0 ? Math.max(0, Math.min(1, ctx.remainingSeconds / ctx.totalSeconds)) : 0;
    const dashOffset = Number((RING_CIRCUMFERENCE * (1 - progressRatio)).toFixed(2));
    const percentRemaining = Math.round(progressRatio * 100);

    const ringColor =
      ctx.status === "completed"
        ? "#10b981"
        : ctx.remainingSeconds <= 5 && ctx.status === "running"
        ? "#f43f5e"
        : "#0cafba";

    const statusBadgeClass =
      ctx.status === "running"
        ? "border-brand/30 bg-teal-50 text-brand-dark"
        : ctx.status === "completed"
        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
        : ctx.status === "paused"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-slate-200 bg-slate-100 text-slate-600";

    const statusLabel =
      ctx.status === "running"
        ? "Running"
        : ctx.status === "completed"
        ? "Completed"
        : ctx.status === "paused"
        ? "Paused"
        : "Ready";

    return (
      <section
        id="tsx-countdown"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="mb-1">Countdown Timer</h1>
            <p className="m-0 text-sm text-slate-600">
              Server-ticking interval via <code className="text-xs">sendInfo</code>, zero-JS SVG
              progress ring, and automatic cleanup on <code className="text-xs">terminate()</code>.
            </p>
          </div>
          <span
            id="countdown-status"
            className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-xs font-semibold ${statusBadgeClass}`}>
            {statusLabel}
          </span>
        </div>

        <div className="mt-6 grid grid-cols-1 items-center gap-6 md:grid-cols-2">
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-6">
            <div className="relative flex items-center justify-center">
              <svg
                id="countdown-ring-svg"
                viewBox="0 0 220 220"
                width="210"
                height="210"
                role="img"
                aria-label={`Remaining time ${formatTime(ctx.remainingSeconds)}`}
                className="block">
                <circle
                  cx="110"
                  cy="110"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#e2e8f0"
                  stroke-width="12"
                />
                <circle
                  cx="110"
                  cy="110"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={ringColor}
                  stroke-width="12"
                  stroke-linecap="round"
                  transform="rotate(-90 110 110)"
                  style={`stroke-dasharray: ${RING_CIRCUMFERENCE}; stroke-dashoffset: ${dashOffset}; transition: stroke-dashoffset 0.35s ease, stroke 0.25s ease;`}
                />
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <output
                  id="countdown-display"
                  className="font-mono text-4xl font-extrabold tracking-tight text-slate-900">
                  {formatTime(ctx.remainingSeconds)}
                </output>
                <span className="mt-1 font-mono text-xs text-slate-500">
                  {percentRemaining}% of {formatTime(ctx.totalSeconds)}
                </span>
              </div>
            </div>

            {ctx.status === "completed" && (
              <p
                id="countdown-finished-banner"
                role="status"
                className="mt-4 mb-0 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800">
                Time is up! Press Start to replay or pick a new preset.
              </p>
            )}
          </div>

          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">Quick Presets</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRESETS.map((preset) => {
                  const isActive = ctx.totalSeconds === preset.seconds && ctx.status !== "running";
                  return (
                    <button
                      key={preset.seconds}
                      id={`preset-${preset.label}`}
                      type="button"
                      phx-click="select-preset"
                      phx-value-seconds={preset.seconds}
                      className={
                        isActive
                          ? "rounded-full border-brand bg-teal-50 px-4 py-1.5 font-mono text-xs font-semibold text-brand-dark"
                          : "rounded-full px-4 py-1.5 font-mono text-xs font-semibold"
                      }>
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              id="countdown-custom-form"
              phx-submit="set-custom"
              phx-change="custom-change"
              className="space-y-2">
              <label htmlFor="countdown-custom-seconds">Custom duration (seconds)</label>
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <input
                    id="countdown-custom-seconds"
                    type="number"
                    name="seconds"
                    min={1}
                    max={3600}
                    value={ctx.customInput}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                  />
                  {ctx.customError && (
                    <span className="invalid-feedback" role="alert">
                      {ctx.customError}
                    </span>
                  )}
                </div>
                <button type="submit" className="shrink-0">
                  Apply
                </button>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
              {ctx.status === "running" ? (
                <button
                  id="countdown-pause-btn"
                  type="button"
                  phx-click="pause"
                  className="border-amber-400 bg-amber-500 text-white hover:border-amber-500 hover:bg-amber-600">
                  Pause
                </button>
              ) : (
                <button
                  id="countdown-start-btn"
                  type="button"
                  phx-click="start"
                  className="border-brand bg-brand text-white hover:border-brand-dark hover:bg-brand-dark">
                  {ctx.status === "paused" ? "Resume" : "Start"}
                </button>
              )}
              <button id="countdown-reset-btn" type="button" phx-click="reset">
                Reset
              </button>
              <button
                id="countdown-extend-btn"
                type="button"
                phx-click="extend"
                phx-value-seconds="15">
                +15s
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  },
});
