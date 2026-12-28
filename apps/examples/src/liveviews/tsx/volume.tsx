import { createLiveView } from "liveviewjs";

export interface VolumeContext {
  volume: number;
  muted: boolean;
  previousVolume: number;
  lastAction: string;
}

export type VolumeEvents =
  | { type: "adjust"; delta: string }
  | { type: "set-level"; level: string }
  | { type: "set-volume"; volume?: string }
  | { type: "toggle-mute" }
  | { type: "reset" }
  | { type: "key-control"; key?: string };

const TOTAL_BARS = 20;

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function getBarColor(barIndex: number, active: boolean, muted: boolean): string {
  if (!active || muted) return "#e2e8f0";
  const ratio = (barIndex + 1) / TOTAL_BARS;
  if (ratio <= 0.55) return "#0cafba";
  if (ratio <= 0.8) return "#f59e0b";
  return "#f43f5e";
}

function getVolumeLabel(volume: number, muted: boolean): string {
  if (muted || volume === 0) return "Muted";
  if (volume < 35) return "Quiet";
  if (volume < 75) return "Balanced";
  return "Peak";
}

function SpeakerIcon({ volume, muted }: { volume: number; muted: boolean }) {
  const effective = muted ? 0 : volume;
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      className={effective === 0 ? "text-slate-400" : "text-brand"}>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      {effective === 0 ? (
        <>
          <line x1="23" y1="9" x2="17" y2="15" />
          <line x1="17" y1="9" x2="23" y2="15" />
        </>
      ) : (
        <>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          {effective >= 50 && <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />}
        </>
      )}
    </svg>
  );
}

export const tsxVolumeLiveView = createLiveView<VolumeContext, VolumeEvents>({
  mount(socket) {
    socket.assign({
      volume: 45,
      muted: false,
      previousVolume: 45,
      lastAction: "Ready — try ArrowUp, ArrowDown, M, or 0",
    });
  },
  handleEvent(event, socket) {
    const ctx = socket.context;
    switch (event.type) {
      case "adjust": {
        const delta = Number.parseInt(event.delta, 10);
        const base = ctx.muted ? ctx.previousVolume : ctx.volume;
        const next = clampVolume(base + (Number.isNaN(delta) ? 0 : delta));
        socket.assign({
          volume: next,
          muted: next === 0,
          previousVolume: next > 0 ? next : ctx.previousVolume,
          lastAction: `${delta >= 0 ? "+" : ""}${delta}% → ${next}%`,
        });
        break;
      }
      case "set-level": {
        const level = clampVolume(Number.parseInt(event.level, 10));
        socket.assign({
          volume: level,
          muted: level === 0,
          previousVolume: level > 0 ? level : ctx.previousVolume,
          lastAction: `Set to ${level}%`,
        });
        break;
      }
      case "set-volume": {
        const level = clampVolume(Number.parseInt(event.volume ?? "0", 10));
        socket.assign({
          volume: level,
          muted: level === 0,
          previousVolume: level > 0 ? level : ctx.previousVolume,
          lastAction: `Scrubbed to ${level}%`,
        });
        break;
      }
      case "toggle-mute": {
        if (ctx.muted) {
          const restored = ctx.previousVolume > 0 ? ctx.previousVolume : 45;
          socket.assign({
            volume: restored,
            muted: false,
            lastAction: `Unmuted (${restored}%)`,
          });
        } else {
          socket.assign({
            previousVolume: ctx.volume > 0 ? ctx.volume : ctx.previousVolume,
            muted: true,
            lastAction: "Muted",
          });
        }
        break;
      }
      case "reset": {
        socket.assign({
          volume: 0,
          muted: false,
          previousVolume: ctx.volume > 0 ? ctx.volume : ctx.previousVolume,
          lastAction: "Reset to 0%",
        });
        break;
      }
      case "key-control": {
        const key = event.key ?? "";
        if (key === "ArrowUp" || key === "+" || key === "=") {
          const base = ctx.muted ? ctx.previousVolume : ctx.volume;
          const next = clampVolume(base + 10);
          socket.assign({
            volume: next,
            muted: false,
            previousVolume: next > 0 ? next : ctx.previousVolume,
            lastAction: `Key [${key}] → ${next}%`,
          });
        } else if (key === "ArrowDown" || key === "-") {
          const base = ctx.muted ? ctx.previousVolume : ctx.volume;
          const next = clampVolume(base - 10);
          socket.assign({
            volume: next,
            muted: next === 0,
            previousVolume: next > 0 ? next : ctx.previousVolume,
            lastAction: `Key [${key}] → ${next}%`,
          });
        } else if (key === "m" || key === "M") {
          if (ctx.muted) {
            const restored = ctx.previousVolume > 0 ? ctx.previousVolume : 45;
            socket.assign({
              volume: restored,
              muted: false,
              lastAction: `Key [${key}] → Unmuted (${restored}%)`,
            });
          } else {
            socket.assign({
              previousVolume: ctx.volume > 0 ? ctx.volume : ctx.previousVolume,
              muted: true,
              lastAction: `Key [${key}] → Muted`,
            });
          }
        } else if (key === "0") {
          socket.assign({
            volume: 0,
            muted: false,
            previousVolume: ctx.volume > 0 ? ctx.volume : ctx.previousVolume,
            lastAction: "Key [0] → Reset to 0%",
          });
        } else if (/^[1-9]$/.test(key)) {
          const next = Number.parseInt(key, 10) * 10;
          socket.assign({
            volume: next,
            muted: false,
            previousVolume: next,
            lastAction: `Key [${key}] → ${next}%`,
          });
        }
        break;
      }
    }
  },
  render(ctx) {
    const effectiveVolume = ctx.muted ? 0 : ctx.volume;
    const activeBars = Math.round((effectiveVolume / 100) * TOTAL_BARS);
    const levelLabel = getVolumeLabel(ctx.volume, ctx.muted);

    const bars = Array.from({ length: TOTAL_BARS }, (_, i) => {
      const barLevel = Math.round(((i + 1) / TOTAL_BARS) * 100);
      const isActive = i < activeBars;
      const height = 28 + Math.round(((i + 1) / TOTAL_BARS) * 92);
      const y = 130 - height;
      const x = 14 + i * 24;
      return {
        index: i,
        barLevel,
        isActive,
        x,
        y,
        height,
        fill: getBarColor(i, isActive, ctx.muted),
      };
    });

    return (
      <section
        id="tsx-volume"
        phx-window-keydown="key-control"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="mb-1">Volume Equalizer</h1>
            <p className="m-0 text-sm text-slate-600">
              Window keyboard controls via <code className="text-xs">phx-window-keydown</code> and a
              zero-JS server-rendered SVG equalizer meter.
            </p>
          </div>
          <span
            id="volume-status-badge"
            className={
              ctx.muted || effectiveVolume === 0
                ? "inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-semibold text-slate-600"
                : effectiveVolume >= 80
                ? "inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 font-mono text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
                : "inline-flex items-center gap-1.5 rounded-full border border-brand/25 bg-teal-50 px-3 py-1 font-mono text-xs font-semibold text-brand-dark"
            }>
            {levelLabel} · {effectiveVolume}%
          </span>
        </div>

        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-950 p-5 text-white">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <SpeakerIcon volume={ctx.volume} muted={ctx.muted} />
              <div>
                <output
                  id="volume-readout"
                  className="block font-mono text-3xl font-bold tracking-tight text-white">
                  {effectiveVolume}%
                </output>
                <span id="volume-last-action" className="text-xs text-slate-400">
                  {ctx.lastAction}
                </span>
              </div>
            </div>
            <span className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-300">
              {ctx.muted ? "AUDIO MUTED" : "OUTPUT ACTIVE"}
            </span>
          </div>

          <svg
            id="volume-equalizer-svg"
            viewBox="0 0 500 144"
            role="img"
            aria-label={`Volume level ${effectiveVolume} percent`}
            className="h-36 w-full select-none">
            <line x1="10" y1="134" x2="490" y2="134" stroke="#334155" stroke-width="1" />
            {bars.map((bar) => (
              <rect
                key={bar.index}
                x={bar.x}
                y={bar.y}
                width="16"
                height={bar.height}
                rx="4"
                fill={bar.fill}
                opacity={bar.isActive ? "1" : "0.24"}
                phx-click="set-level"
                phx-value-level={bar.barLevel}
                style="cursor: pointer; transition: fill 120ms ease, opacity 120ms ease;"
              />
            ))}
          </svg>
        </div>

        <form phx-change="set-volume" className="mt-4">
          <label htmlFor="volume-slider" className="mb-1.5 flex items-center justify-between">
            <span>Fine Level Control</span>
            <span className="font-mono text-xs text-slate-500">{effectiveVolume} / 100</span>
          </label>
          <input
            id="volume-slider"
            type="range"
            name="volume"
            min={0}
            max={100}
            step={5}
            value={effectiveVolume}
            className="h-2 w-full cursor-pointer accent-brand"
          />
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" id="vol-down-10" phx-click="adjust" phx-value-delta="-10">
            -10%
          </button>
          <button type="button" id="vol-down-5" phx-click="adjust" phx-value-delta="-5">
            -5%
          </button>
          <button
            type="button"
            id="vol-up-5"
            phx-click="adjust"
            phx-value-delta="5"
            className="border-brand/40 bg-teal-50 text-brand-dark hover:bg-teal-100">
            +5%
          </button>
          <button
            type="button"
            id="vol-up-10"
            phx-click="adjust"
            phx-value-delta="10"
            className="border-brand bg-brand text-white hover:border-brand-dark hover:bg-brand-dark">
            +10%
          </button>
          <button
            type="button"
            id="vol-mute-btn"
            phx-click="toggle-mute"
            className={
              ctx.muted
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : undefined
            }>
            {ctx.muted ? "Unmute" : "Mute"}
          </button>
          <button type="button" id="vol-reset-btn" phx-click="reset">
            Reset (0%)
          </button>
          <button type="button" id="vol-max-btn" phx-click="set-level" phx-value-level="100">
            Max (100%)
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">Keyboard shortcuts:</span>
          <span>
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
              ↑
            </kbd>{" "}
            +10%
          </span>
          <span>
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
              ↓
            </kbd>{" "}
            -10%
          </span>
          <span>
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
              M
            </kbd>{" "}
            Mute / Unmute
          </span>
          <span>
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
              0
            </kbd>{" "}
            Reset
          </span>
          <span>
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
              1–9
            </kbd>{" "}
            10%–90%
          </span>
        </div>
      </section>
    );
  },
});
