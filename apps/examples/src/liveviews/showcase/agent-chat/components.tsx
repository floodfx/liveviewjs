import {
  JS,
  LiveFileInput,
  uploadErrors,
  uploadErrorToString,
  type UploadConfig,
} from "liveviewjs";
import { QUICK_PROMPTS } from "./demoAgent";
import type {
  AgentActivityNotice,
  AgentChatContext,
  AgentMessage,
  AgentMode,
  AgentToolCall,
  AttachedContextFile,
  WebGpuStatus,
} from "./types";

export function AgentHeader({ mode }: { mode: AgentMode }) {
  return (
    <header class="border-b border-slate-200 bg-slate-950 px-5 py-4 text-white">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <span class="inline-block h-2.5 w-2.5 rounded-full bg-brand"></span>
            <h1 class="mb-0 font-display text-lg font-bold tracking-tight text-white">
              AI Agent Chat &amp; Tool-Use Studio
            </h1>
          </div>
          <p class="mt-0.5 mb-0 text-xs text-slate-300">
            O(1) LiveView streams · <code class="text-brand">JS.toggle</code> traces ·
            Human-in-the-loop tool gates · <code class="text-brand">AbortSignal</code> stop
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div
            id="agent-mode-switcher"
            role="tablist"
            aria-label="Agent backend mode"
            class="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-1">
            <button
              id="mode-btn-demo"
              type="button"
              role="tab"
              aria-selected={mode === "demo" ? "true" : "false"}
              phx-click="set-mode"
              phx-value-mode="demo"
              class={
                mode === "demo"
                  ? "rounded-md border-0 bg-brand px-3 py-1 text-xs font-semibold text-white shadow-xs hover:bg-brand-dark"
                  : "rounded-md border-0 bg-transparent px-3 py-1 text-xs font-medium text-slate-300 shadow-none hover:bg-slate-800 hover:text-white"
              }>
              Instant Demo (0ms)
            </button>
            <button
              id="mode-btn-openrouter"
              type="button"
              role="tab"
              aria-selected={mode === "openrouter" ? "true" : "false"}
              phx-click="set-mode"
              phx-value-mode="openrouter"
              class={
                mode === "openrouter"
                  ? "rounded-md border-0 bg-brand px-3 py-1 text-xs font-semibold text-white shadow-xs hover:bg-brand-dark"
                  : "rounded-md border-0 bg-transparent px-3 py-1 text-xs font-medium text-slate-300 shadow-none hover:bg-slate-800 hover:text-white"
              }>
              OpenRouter (free)
            </button>
            <button
              id="mode-btn-webgpu"
              type="button"
              role="tab"
              aria-selected={mode === "webgpu" ? "true" : "false"}
              phx-click="set-mode"
              phx-value-mode="webgpu"
              class={
                mode === "webgpu"
                  ? "rounded-md border-0 bg-brand px-3 py-1 text-xs font-semibold text-white shadow-xs hover:bg-brand-dark"
                  : "rounded-md border-0 bg-transparent px-3 py-1 text-xs font-medium text-slate-300 shadow-none hover:bg-slate-800 hover:text-white"
              }>
              Local WebGPU
            </button>
          </div>

          <button
            id="agent-clear-btn"
            type="button"
            phx-click="clear-chat"
            class="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 shadow-none hover:border-slate-500 hover:bg-slate-800 hover:text-white">
            Reset
          </button>
        </div>
      </div>
    </header>
  );
}

export function OpenRouterConfigStrip({ openRouterError }: { openRouterError: string | null }) {
  return (
    <div id="agent-openrouter-panel" class="border-b border-slate-200 bg-teal-50/50 px-5 py-3.5">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="min-w-[260px] flex-1" phx-update="ignore" id="openrouter-key-wrapper">
          <label for="openrouter-api-key-input" class="mb-1 text-xs font-semibold text-slate-800">
            OpenRouter BYOK API Key (model:{" "}
            <code class="font-mono text-brand-dark">openrouter/free</code>)
          </label>
          <input
            id="openrouter-api-key-input"
            type="password"
            autocomplete="off"
            placeholder="sk-or-v1-..."
            class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
          />
          <p id="openrouter-key-status" class="mt-1 mb-0 text-[11px] text-slate-600">
            Key stays strictly in browser sessionStorage (never persisted server-side)
          </p>
        </div>
        <button
          type="button"
          data-clear-openrouter-key="true"
          class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-400 hover:bg-slate-50">
          Clear Key
        </button>
      </div>
      {openRouterError ? (
        <div
          id="openrouter-error-banner"
          class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          <span class="font-medium">{openRouterError}</span>
          <button
            id="openrouter-retry-btn"
            type="button"
            data-openrouter-retry="true"
            class="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100">
            Retry
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function WebGpuConfigStrip({
  status,
  progress,
  message,
}: {
  status: WebGpuStatus;
  progress: number;
  message: string;
}) {
  return (
    <div
      id="agent-webgpu-panel"
      phx-hook="AgentWebGpuHook"
      class="border-b border-slate-200 bg-slate-50 px-5 py-3.5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="font-display text-xs font-semibold text-slate-900">
              Local Browser WebGPU — SmolLM2-360M
            </span>
            <span
              id="webgpu-status-badge"
              class={
                status === "ready"
                  ? "rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-brand-dark ring-1 ring-brand/25"
                  : status === "unsupported" || status === "error"
                  ? "rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200"
                  : "rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
              }>
              {status}
            </span>
          </div>
          <p id="webgpu-status-message" class="mt-1 mb-0 text-xs text-slate-600">
            {message}
          </p>
          {status === "loading" ? (
            <div class="mt-2 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-slate-200">
              <div
                class="h-full bg-brand transition-all duration-300"
                style={`width: ${progress}%`}></div>
            </div>
          ) : null}
        </div>
        <button
          id="webgpu-load-btn"
          type="button"
          data-webgpu-load="true"
          disabled={status === "loading"}
          class="rounded-lg border border-brand bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark disabled:opacity-60">
          {status === "ready"
            ? "SmolLM2-360M Ready"
            : status === "loading"
            ? `Loading (${progress}%)...`
            : "Load SmolLM2-360M (WebGPU)"}
        </button>
      </div>
    </div>
  );
}

export function PubSubActivityStrip({ notice }: { notice: AgentActivityNotice }) {
  return (
    <div
      id="agent-pubsub-activity"
      class="flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-slate-50/90 px-5 py-2 text-xs text-slate-600">
      <span class="inline-flex items-center gap-1.5 font-semibold text-brand-dark">
        <span class="h-1.5 w-1.5 rounded-full bg-brand"></span>
        PubSub Live Activity:
      </span>
      <span class="truncate font-mono text-[11px] text-slate-700">
        [{notice.at}] {notice.actor} {notice.summary} ({notice.mode})
      </span>
    </div>
  );
}

export function AgentModeStrips({ ctx }: { ctx: AgentChatContext }) {
  return (
    <>
      {ctx.mode === "openrouter" ? (
        <OpenRouterConfigStrip openRouterError={ctx.openRouterError} />
      ) : null}
      {ctx.mode === "webgpu" ? (
        <WebGpuConfigStrip
          status={ctx.webGpuStatus}
          progress={ctx.webGpuProgress}
          message={ctx.webGpuMessage}
        />
      ) : null}
      {ctx.activityNotices.length > 0 ? (
        <PubSubActivityStrip notice={ctx.activityNotices[0]} />
      ) : null}
    </>
  );
}

export function ThinkingTrace({ messageId, steps }: { messageId: string; steps: string[] }) {
  return (
    <div class="mb-2.5">
      <button
        type="button"
        phx-click={JS.toggle({ to: `#thinking-${messageId}` })}
        class="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-none hover:border-brand/40 hover:bg-teal-50/40 hover:text-brand-dark">
        <span>Thinking trace</span>
        <span class="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
          {steps.length}
        </span>
      </button>
      <div
        id={`thinking-${messageId}`}
        style="display: none;"
        class="mt-2 rounded-xl border border-slate-200/90 bg-slate-900 px-3.5 py-2.5 font-mono text-xs text-slate-200">
        <ol class="m-0 list-decimal space-y-1 pl-4">
          {steps.map((step) => (
            <li class="leading-relaxed text-slate-300">{step}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export function ToolCallCard({ toolCall }: { toolCall: AgentToolCall }) {
  return (
    <div
      id={`tool-card-${toolCall.id}`}
      class="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100/80 px-3.5 py-2">
        <div class="flex items-center gap-2">
          <span class="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-brand">
            TOOL
          </span>
          <span class="font-mono text-xs font-semibold text-slate-900">{toolCall.name}</span>
          <span class="text-xs text-slate-500">{toolCall.description}</span>
        </div>
        <span
          class={
            toolCall.status === "completed"
              ? "rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-dark ring-1 ring-brand/25"
              : toolCall.status === "denied"
              ? "rounded-full bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200"
              : toolCall.status === "running"
              ? "rounded-full bg-sky-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200"
              : "rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200"
          }>
          {toolCall.status === "awaiting_approval" ? "awaiting approval" : toolCall.status}
        </span>
      </div>

      <pre class="m-0 overflow-x-auto bg-slate-950 px-3.5 py-2.5 font-mono text-xs leading-relaxed text-teal-200">
        <code>{toolCall.sql}</code>
      </pre>

      {toolCall.status === "awaiting_approval" ? (
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5">
          <span class="text-xs font-medium text-amber-950">
            Human-in-the-loop gate: inspect the SQL query above before execution.
          </span>
          <div class="flex items-center gap-2">
            <button
              id="approve-tool-btn"
              type="button"
              phx-click="approve-tool"
              class="rounded-lg border border-brand bg-brand px-3 py-1 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark">
              Approve &amp; Run Tool
            </button>
            <button
              id="deny-tool-btn"
              type="button"
              phx-click="deny-tool"
              class="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50">
              Deny Tool
            </button>
          </div>
        </div>
      ) : null}

      {toolCall.result ? (
        <div class="border-t border-slate-200 bg-white px-3.5 py-2.5">
          <div class="mb-2 flex items-center justify-between text-[11px] text-slate-500">
            <span class="font-semibold text-slate-700">SQLite Query Result</span>
            <span class="font-mono">
              {toolCall.result.rowCount} rows · {toolCall.result.durationMs}
            </span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-left font-mono text-xs">
              <thead>
                <tr class="border-b border-slate-200 text-[11px] text-slate-500">
                  {toolCall.result.columns.map((col) => (
                    <th class="px-2 py-1 font-semibold">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {toolCall.result.rows.map((row) => (
                  <tr class="border-b border-slate-100 last:border-b-0">
                    {row.map((cell) => (
                      <td class="px-2 py-1.5 text-slate-800">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AgentMessageBubble({ domId, msg }: { domId: string; msg: AgentMessage }) {
  return (
    <article
      id={domId}
      class={
        msg.role === "user"
          ? "ml-auto max-w-[85%] rounded-2xl rounded-tr-sm border border-brand/25 bg-brand px-4 py-3 text-sm text-white shadow-xs"
          : "mr-auto w-full max-w-[92%] rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3.5 text-sm text-slate-800 shadow-xs"
      }>
      <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div class="flex items-center gap-2">
          <span
            class={
              msg.role === "user"
                ? "font-display font-semibold text-teal-50"
                : "font-display font-semibold text-slate-900"
            }>
            {msg.role === "user" ? "You" : "LiveViewJS Agent"}
          </span>
          <span
            class={
              msg.role === "user"
                ? "rounded-full bg-white/15 px-2 py-0.5 font-mono text-[10px] text-white"
                : "rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600"
            }>
            {msg.mode}
          </span>
          {msg.status === "streaming" ? (
            <span class="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-brand-dark">
              <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-brand"></span>
              streaming
            </span>
          ) : null}
          {msg.status === "stopped" ? (
            <span class="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200">
              stopped
            </span>
          ) : null}
          {msg.status === "error" ? (
            <span class="rounded-full bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-700 ring-1 ring-rose-200">
              error
            </span>
          ) : null}
        </div>
        <span
          class={
            msg.role === "user"
              ? "font-mono text-[10px] text-teal-100"
              : "font-mono text-[10px] text-slate-400"
          }>
          {msg.timestamp}
        </span>
      </div>

      {/* Collapsible Thinking Trace via JS.toggle */}
      {msg.role === "assistant" && msg.thinkingSteps.length > 0 ? (
        <ThinkingTrace messageId={msg.id} steps={msg.thinkingSteps} />
      ) : null}

      {/* Message Content */}
      <div class="whitespace-pre-wrap leading-relaxed">
        {msg.content || (msg.status === "streaming" ? "Thinking..." : "")}
      </div>

      {/* Simulated SQLite Tool-Call Card + HITL Approve / Deny Gate */}
      {msg.toolCall ? <ToolCallCard toolCall={msg.toolCall} /> : null}
    </article>
  );
}

export function ContextUploadBar({
  upload,
  attachedFiles,
}: {
  upload: UploadConfig;
  attachedFiles: AttachedContextFile[];
}) {
  const uploadConfigErrors = uploadErrors(upload);

  return (
    <form
      id="agent-upload-form"
      phx-change="validate-upload"
      phx-submit="attach-files"
      class="mb-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3.5 py-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span class="font-semibold text-slate-700">Context file (.txt/.md/.json/.csv):</span>
          <LiveFileInput
            upload={upload}
            class="text-xs text-slate-600 file:mr-2 file:rounded-md file:border-0 file:bg-slate-200 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-300"
          />
        </div>
        {upload.entries.length > 0 ? (
          <button
            id="attach-context-submit"
            type="submit"
            class="rounded-md border border-brand bg-brand px-2.5 py-1 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark">
            Attach to Context ({upload.entries.length})
          </button>
        ) : null}
      </div>

      {uploadConfigErrors.map((err) => (
        <p class="invalid-feedback mb-0">{uploadErrorToString(err)}</p>
      ))}

      {upload.entries.length > 0 ? (
        <ul class="mt-2 mb-0 flex list-none flex-wrap gap-2 p-0">
          {upload.entries.map((entry) => (
            <li
              id={`ctx-entry-${entry.ref}`}
              class="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs">
              <span class="font-medium text-slate-800">{entry.name}</span>
              <span class="font-mono text-[11px] text-slate-500">{entry.progress}%</span>
              {uploadErrors(upload, entry).map((err) => (
                <span class="entry-error mt-0">{uploadErrorToString(err)}</span>
              ))}
              <button
                type="button"
                phx-click="cancel-upload"
                phx-value-ref={entry.ref}
                class="border-0 bg-transparent px-1 py-0 text-xs text-slate-500 shadow-none hover:text-rose-600">
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {attachedFiles.length > 0 ? (
        <div class="mt-2 flex flex-wrap items-center gap-1.5">
          {attachedFiles.map((file) => (
            <span
              id={`attached-${file.id}`}
              class="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-teal-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-dark">
              <span>{file.name}</span>
              <span class="font-mono text-[10px] text-slate-500">{file.charCount} chars</span>
              <button
                type="button"
                phx-click="remove-context-file"
                phx-value-id={file.id}
                aria-label={`Remove ${file.name}`}
                class="border-0 bg-transparent p-0 text-xs font-bold text-brand-dark shadow-none hover:text-rose-600">
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </form>
  );
}

export function PromptComposer({
  ctx,
  upload,
}: {
  ctx: AgentChatContext;
  upload: UploadConfig | undefined;
}) {
  return (
    <footer class="border-t border-slate-200 bg-white px-5 py-4">
      {/* Quick Prompts */}
      <div class="mb-3 flex flex-wrap items-center gap-1.5">
        <span class="text-[11px] font-semibold text-slate-500">Try:</span>
        {QUICK_PROMPTS.map((q) => (
          <button
            type="button"
            phx-click="quick-prompt"
            phx-value-prompt={q}
            disabled={ctx.isStreaming}
            class="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-none hover:border-brand/50 hover:bg-teal-50/60 hover:text-brand-dark disabled:opacity-50">
            {q}
          </button>
        ))}
      </div>

      {/* Optional Text File Attachment via LiveFileInput */}
      {upload ? <ContextUploadBar upload={upload} attachedFiles={ctx.attachedFiles} /> : null}

      {/* Prompt Composer Form + Mid-Stream Stop Button */}
      <form
        id="agent-prompt-form"
        phx-change="draft-change"
        phx-submit="send-prompt"
        class="flex flex-wrap items-center gap-2">
        <input id="agent-openrouter-key-hidden" type="hidden" name="api_key" value="" />
        <input
          id="agent-prompt-input"
          type="text"
          name="prompt"
          value={ctx.promptDraft}
          placeholder={
            ctx.awaitingApproval
              ? "Approve or deny the pending tool call above, or send a new prompt..."
              : ctx.mode === "openrouter"
              ? "Ask OpenRouter (openrouter/free)..."
              : ctx.mode === "webgpu"
              ? "Ask local SmolLM2-360M (WebGPU)..."
              : "Ask the LiveViewJS Agent (Instant Demo with SQLite tool gate)..."
          }
          class="min-w-[220px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
        />
        {ctx.isStreaming ? (
          <button
            id="agent-stop-btn"
            type="button"
            phx-click="stop-stream"
            class="rounded-xl border border-rose-600 bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:border-rose-700 hover:bg-rose-700">
            Stop
          </button>
        ) : (
          <button
            id="agent-send-btn"
            type="submit"
            class="rounded-xl border border-brand bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:border-brand-dark hover:bg-brand-dark">
            Send
          </button>
        )}
      </form>
    </footer>
  );
}
