import type { HooksOptions } from "liveviewjs";

const OPENROUTER_SESSION_KEY = "liveviewjs:showcase:openrouter_key";
const WEBGPU_MODEL_ID = "SmolLM2-360M-Instruct-q4f16_1-MLC";

interface NavigatorWithGpu {
  gpu?: {
    requestAdapter?: () => Promise<unknown | null>;
  };
}

interface WebLlmStreamChunk {
  choices?: Array<{
    delta?: {
      content?: string;
    };
  }>;
}

interface WebLlmEngine {
  chat: {
    completions: {
      create(options: {
        messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
        stream: true;
        temperature?: number;
      }): Promise<AsyncIterable<WebLlmStreamChunk>>;
    };
  };
  interruptGenerate?: () => void;
}

interface WebLlmModule {
  CreateMLCEngine(
    modelId: string,
    options?: {
      initProgressCallback?: (report: { progress?: number; text?: string }) => void;
    }
  ): Promise<WebLlmEngine>;
}

let cachedWebGpuEngine: WebLlmEngine | null = null;
let webGpuLoadingPromise: Promise<WebLlmEngine> | null = null;

function readSessionApiKey(): string {
  try {
    return window.sessionStorage.getItem(OPENROUTER_SESSION_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeSessionApiKey(value: string): void {
  try {
    if (value) {
      window.sessionStorage.setItem(OPENROUTER_SESSION_KEY, value);
    } else {
      window.sessionStorage.removeItem(OPENROUTER_SESSION_KEY);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

function syncByokDom(root: HTMLElement): void {
  const key = readSessionApiKey();
  const hiddenInput = root.querySelector("#agent-openrouter-key-hidden") as HTMLInputElement | null;
  if (hiddenInput) {
    hiddenInput.value = key;
  }
  const visibleInput = root.querySelector("#openrouter-api-key-input") as HTMLInputElement | null;
  if (visibleInput && document.activeElement !== visibleInput && visibleInput.value !== key) {
    visibleInput.value = key;
  }
  const statusEl = root.querySelector("#openrouter-key-status");
  if (statusEl) {
    statusEl.textContent = key
      ? "Key saved in browser sessionStorage (never persisted server-side)"
      : "No API key saved yet — stays in browser sessionStorage only";
  }
}

/**
 * Browser hooks for the AI Agent Chat Studio & Multiplayer Presence Arena showcase apps.
 * Spread into `new LiveSocket("/live", Socket, { hooks: { ...tsxDemoHooks, ...showcaseDemoHooks } })`.
 */
export const showcaseDemoHooks: HooksOptions = {
  AgentByokHook: {
    mounted() {
      syncByokDom(this.el);

      const onInput = (event: Event) => {
        const target = event.target as HTMLElement | null;
        if (target && target.id === "openrouter-api-key-input") {
          const val = (target as HTMLInputElement).value.trim();
          writeSessionApiKey(val);
          syncByokDom(this.el);
        }
      };

      const onClick = (event: Event) => {
        const target = event.target as HTMLElement | null;
        if (!target) return;

        if (target.closest("[data-clear-openrouter-key]")) {
          writeSessionApiKey("");
          const visibleInput = this.el.querySelector(
            "#openrouter-api-key-input"
          ) as HTMLInputElement | null;
          if (visibleInput) {
            visibleInput.value = "";
          }
          syncByokDom(this.el);
          return;
        }

        if (target.closest("[data-openrouter-retry]")) {
          event.preventDefault();
          this.pushEvent("retry-last", { api_key: readSessionApiKey() });
        }
      };

      const onSubmit = (event: Event) => {
        const target = event.target as HTMLElement | null;
        if (target && target.id === "agent-prompt-form") {
          syncByokDom(this.el);
        }
      };

      this._onInput = onInput;
      this._onClick = onClick;
      this._onSubmit = onSubmit;

      this.el.addEventListener("input", onInput);
      this.el.addEventListener("click", onClick);
      this.el.addEventListener("submit", onSubmit, true);
    },
    updated() {
      syncByokDom(this.el);
    },
    destroyed() {
      if (this._onInput) {
        this.el.removeEventListener("input", this._onInput as EventListener);
      }
      if (this._onClick) {
        this.el.removeEventListener("click", this._onClick as EventListener);
      }
      if (this._onSubmit) {
        this.el.removeEventListener("submit", this._onSubmit as EventListener, true);
      }
      this._onInput = null;
      this._onClick = null;
      this._onSubmit = null;
    },
  },

  AgentWebGpuHook: {
    mounted() {
      let aborted = false;

      if (cachedWebGpuEngine) {
        this.pushEvent("webgpu-status", {
          status: "ready",
          progress: 100,
          message: `${WEBGPU_MODEL_ID} ready on local WebGPU`,
        });
      }

      const loadEngine = async () => {
        if (typeof window !== "undefined" && window.isSecureContext === false) {
          this.pushEvent("webgpu-status", {
            status: "unsupported",
            progress: 0,
            message: "WebGPU requires HTTPS or localhost",
          });
          return;
        }
        const nav = (typeof navigator !== "undefined" ? navigator : undefined) as
          | NavigatorWithGpu
          | undefined;
        if (!nav?.gpu || typeof nav.gpu.requestAdapter !== "function") {
          this.pushEvent("webgpu-status", {
            status: "unsupported",
            progress: 0,
            message: "WebGPU unavailable in this browser",
          });
          return;
        }

        let adapter: unknown | null = null;
        try {
          adapter = await nav.gpu.requestAdapter();
        } catch {
          adapter = null;
        }

        if (!adapter) {
          this.pushEvent("webgpu-status", {
            status: "unsupported",
            progress: 0,
            message: "WebGPU unavailable in this browser",
          });
          return;
        }

        if (cachedWebGpuEngine) {
          this.pushEvent("webgpu-status", {
            status: "ready",
            progress: 100,
            message: `${WEBGPU_MODEL_ID} ready on local WebGPU`,
          });
          return;
        }

        this.pushEvent("webgpu-status", {
          status: "loading",
          progress: 5,
          message: "Loading @mlc-ai/web-llm from CDN...",
        });

        try {
          if (!webGpuLoadingPromise) {
            // Constructed dynamically so bundlers never pull @mlc-ai/web-llm into the initial bundle
            const cdnUrl = ["https://esm.run/", "@mlc-ai/web-llm"].join("");
            const mod = (await import(/* @vite-ignore */ cdnUrl)) as WebLlmModule;
            webGpuLoadingPromise = mod.CreateMLCEngine(WEBGPU_MODEL_ID, {
              initProgressCallback: (report) => {
                const pct = Math.max(5, Math.min(99, Math.round((report.progress ?? 0) * 100)));
                this.pushEvent("webgpu-status", {
                  status: "loading",
                  progress: pct,
                  message: report.text || `Loading ${WEBGPU_MODEL_ID} (${pct}%)`,
                });
              },
            });
          }

          cachedWebGpuEngine = await webGpuLoadingPromise;
          this.pushEvent("webgpu-status", {
            status: "ready",
            progress: 100,
            message: `${WEBGPU_MODEL_ID} ready on local WebGPU`,
          });
        } catch (err) {
          webGpuLoadingPromise = null;
          const detail = err instanceof Error ? err.message : String(err);
          this.pushEvent("webgpu-status", {
            status: "error",
            progress: 0,
            message: `Failed to initialize WebGPU model: ${detail}`,
          });
        }
      };

      const onClick = (event: Event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest("[data-webgpu-load]")) {
          event.preventDefault();
          void loadEngine();
        }
      };

      this._onClick = onClick;
      this.el.addEventListener("click", onClick);

      this.handleEvent("webgpu-abort", () => {
        aborted = true;
        try {
          cachedWebGpuEngine?.interruptGenerate?.();
        } catch {
          // Ignore interruption errors
        }
      });

      this.handleEvent<{ messageId: string; prompt: string; systemPrompt?: string }>(
        "webgpu-generate",
        async ({ messageId, prompt, systemPrompt }) => {
          if (!cachedWebGpuEngine) {
            this.pushEvent("webgpu-error", {
              messageId,
              error: "WebGPU model is not loaded yet. Click Load SmolLM2-360M first.",
            });
            return;
          }
          aborted = false;
          try {
            const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
              {
                role: "system",
                content:
                  systemPrompt ||
                  "You are a concise, helpful engineering assistant running locally via WebGPU inside LiveViewJS.",
              },
              { role: "user", content: prompt },
            ];
            const stream = await cachedWebGpuEngine.chat.completions.create({
              messages,
              stream: true,
              temperature: 0.4,
            });
            for await (const chunk of stream) {
              if (aborted) {
                break;
              }
              const delta = chunk.choices?.[0]?.delta?.content ?? "";
              if (delta) {
                this.pushEvent("webgpu-chunk", { messageId, delta });
              }
            }
            this.pushEvent("webgpu-done", { messageId, stopped: aborted });
          } catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            this.pushEvent("webgpu-error", { messageId, error: detail });
          }
        }
      );
    },
    destroyed() {
      if (this._onClick) {
        this.el.removeEventListener("click", this._onClick as EventListener);
      }
      this._onClick = null;
    },
  },

  AgentAutoScrollHook: {
    mounted() {
      const container = this.el;
      const scrollIfNearBottom = () => {
        const distanceFromBottom =
          container.scrollHeight - container.scrollTop - container.clientHeight;
        if (distanceFromBottom < 180) {
          container.scrollTop = container.scrollHeight;
        }
      };

      const observer = new MutationObserver(() => {
        scrollIfNearBottom();
      });
      observer.observe(container, { childList: true, subtree: true, characterData: true });
      this._observer = observer;
      container.scrollTop = container.scrollHeight;
    },
    destroyed() {
      if (this._observer) {
        (this._observer as MutationObserver).disconnect();
      }
      this._observer = null;
    },
  },

  PresenceReactionHook: {
    mounted() {
      const activeTimers = new Set<number>();
      this._timers = activeTimers;

      this.handleEvent<{ emoji: string; actor: string; color?: string }>(
        "presence-reaction",
        ({ emoji, actor }) => {
          const pill = document.createElement("div");
          const leftPct = 10 + Math.round(Math.random() * 76);
          const driftPx = Math.round((Math.random() - 0.5) * 44);
          pill.className =
            "pointer-events-none absolute bottom-2 z-20 inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-2.5 py-1 text-xs font-semibold text-slate-800 shadow-md backdrop-blur";
          pill.style.left = `${leftPct}%`;
          pill.style.transform = "translate(-50%, 0)";

          const emojiSpan = document.createElement("span");
          emojiSpan.className = "text-base leading-none";
          emojiSpan.textContent = emoji;

          const actorSpan = document.createElement("span");
          actorSpan.className = "max-w-[7rem] truncate text-[11px] text-slate-600";
          actorSpan.textContent = actor;

          pill.appendChild(emojiSpan);
          pill.appendChild(actorSpan);
          this.el.appendChild(pill);

          if (typeof pill.animate === "function") {
            const anim = pill.animate(
              [
                { opacity: 0, transform: "translate(-50%, 8px) scale(0.82)" },
                {
                  opacity: 1,
                  transform: `translate(calc(-50% + ${Math.round(
                    driftPx * 0.4
                  )}px), -28px) scale(1.04)`,
                  offset: 0.25,
                },
                {
                  opacity: 1,
                  transform: `translate(calc(-50% + ${driftPx}px), -82px) scale(1)`,
                  offset: 0.72,
                },
                {
                  opacity: 0,
                  transform: `translate(calc(-50% + ${driftPx}px), -122px) scale(0.94)`,
                },
              ],
              { duration: 1750, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
            );
            anim.onfinish = () => pill.remove();
          } else {
            const timerId = window.setTimeout(() => {
              activeTimers.delete(timerId);
              pill.remove();
            }, 1600);
            activeTimers.add(timerId);
          }
        }
      );
    },
    destroyed() {
      const timers = this._timers as Set<number> | undefined;
      if (timers) {
        for (const id of timers) {
          window.clearTimeout(id);
        }
        timers.clear();
      }
      this.el.innerHTML = "";
    },
  },
};
