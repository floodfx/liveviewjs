import {
  JS,
  LiveFileInput,
  uploadErrors,
  uploadErrorToString,
  type UploadConfig,
} from "liveviewjs";
import { QUICK_PROMPTS } from "./demoAgent";
import type {
  AgentChatContext,
  AgentMessage,
  AgentMode,
  AgentToolCall,
  AttachedContextFile,
  WebGpuStatus,
} from "./types";

export function AgentHeader({ mode }: { mode: AgentMode }) {
  return (
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-5 py-3">
      <div class="flex items-center gap-2">
        <span class="inline-block h-2 w-2 rounded-full bg-brand"></span>
        <h1 class="mb-0 font-display text-sm font-semibold tracking-tight text-slate-900">
          Agent Chat
        </h1>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div
          id="agent-mode-switcher"
          role="tablist"
          aria-label="Agent mode"
          class="inline-flex rounded-lg border border-slate-200/80 bg-slate-100/90 p-0.5">
          <button
            id="mode-btn-demo"
            type="button"
            role="tab"
            aria-selected={mode === "demo" ? "true" : "false"}
            phx-click="set-mode"
            phx-value-mode="demo"
            class={
              mode === "demo"
                ? "rounded-md border-0 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 shadow-xs"
                : "rounded-md border-0 bg-transparent px-2.5 py-1 text-xs font-medium text-slate-600 shadow-none hover:text-slate-900"
            }>
            Demo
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
                ? "rounded-md border-0 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 shadow-xs"
                : "rounded-md border-0 bg-transparent px-2.5 py-1 text-xs font-medium text-slate-600 shadow-none hover:text-slate-900"
            }>
            OpenRouter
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
                ? "rounded-md border-0 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 shadow-xs"
                : "rounded-md border-0 bg-transparent px-2.5 py-1 text-xs font-medium text-slate-600 shadow-none hover:text-slate-900"
            }>
            WebGPU
          </button>
        </div>

        <button
          id="agent-clear-btn"
          type="button"
          phx-click="clear-chat"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-none hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900">
          Reset
        </button>
      </div>
    </header>
  );
}

export function OpenRouterConfigStrip({ openRouterError }: { openRouterError: string | null }) {
  return (
    <div
      id="agent-openrouter-panel"
      class="border-b border-slate-200/80 bg-slate-50/70 px-5 py-2.5">
      <div class="flex flex-wrap items-center gap-2">
        <div
          class="flex min-w-[220px] flex-1 flex-wrap items-center gap-2"
          phx-update="ignore"
          id="openrouter-key-wrapper">
          <label for="openrouter-api-key-input" class="sr-only">
            OpenRouter API key
          </label>
          <input
            id="openrouter-api-key-input"
            type="password"
            autocomplete="off"
            placeholder="OpenRouter API key (sk-or-v1-...)"
            class="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          <span id="openrouter-key-status" class="text-[11px] text-slate-400">
            openrouter/free
          </span>
        </div>
        <button
          type="button"
          data-clear-openrouter-key="true"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-none hover:border-slate-300 hover:text-slate-900">
          Clear
        </button>
      </div>
      {openRouterError ? (
        <div
          id="openrouter-error-banner"
          class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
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
      class="border-b border-slate-200/80 bg-slate-50/70 px-5 py-2.5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono text-xs font-medium text-slate-800">SmolLM2-360M</span>
            <span
              id="webgpu-status-badge"
              class={
                status === "ready"
                  ? "rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-brand-dark ring-1 ring-brand/25"
                  : status === "unsupported" || status === "error"
                  ? "rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200"
                  : "rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-600"
              }>
              {status}
            </span>
            {message ? (
              <span id="webgpu-status-message" class="truncate text-xs text-slate-500">
                {message}
              </span>
            ) : null}
          </div>
          {status === "loading" ? (
            <div class="mt-2 h-1 w-full max-w-xs overflow-hidden rounded-full bg-slate-200">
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
          class="rounded-lg border border-brand bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark disabled:opacity-60">
          {status === "ready"
            ? "Ready"
            : status === "loading"
            ? `Loading ${progress}%`
            : "Load model"}
        </button>
      </div>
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
    </>
  );
}

export function ThinkingTrace({ messageId, steps }: { messageId: string; steps: string[] }) {
  return (
    <div class="mb-2">
      <button
        type="button"
        phx-click={JS.toggle({ to: `#thinking-${messageId}` })}
        class="inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500 shadow-none hover:border-slate-300 hover:text-slate-800">
        <span>Thinking</span>
        <span class="font-mono text-[10px] text-slate-400">{steps.length}</span>
      </button>
      <div
        id={`thinking-${messageId}`}
        style="display: none;"
        class="mt-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <ol class="m-0 list-decimal space-y-1 pl-4">
          {steps.map((step) => (
            <li class="leading-relaxed">{step}</li>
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
      class="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div class="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-1.5">
        <span class="font-mono text-xs font-medium text-slate-800">{toolCall.name}</span>
        <span
          class={
            toolCall.status === "completed"
              ? "rounded-full bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-medium text-brand-dark ring-1 ring-brand/25"
              : toolCall.status === "denied"
              ? "rounded-full bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-medium text-rose-700 ring-1 ring-rose-200"
              : toolCall.status === "running"
              ? "rounded-full bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-700 ring-1 ring-sky-200"
              : "rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-800 ring-1 ring-amber-200"
          }>
          {toolCall.status === "awaiting_approval" ? "awaiting approval" : toolCall.status}
        </span>
      </div>

      <pre class="m-0 overflow-x-auto bg-slate-950 px-3.5 py-2.5 font-mono text-xs leading-relaxed text-teal-200">
        <code>{toolCall.sql}</code>
      </pre>

      {toolCall.status === "awaiting_approval" ? (
        <div class="flex items-center justify-end gap-2 border-t border-slate-200/80 bg-slate-50/80 px-3 py-2">
          <button
            id="deny-tool-btn"
            type="button"
            phx-click="deny-tool"
            class="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-none hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700">
            Deny
          </button>
          <button
            id="approve-tool-btn"
            type="button"
            phx-click="approve-tool"
            class="rounded-lg border border-brand bg-brand px-3 py-1 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark">
            Approve
          </button>
        </div>
      ) : null}

      {toolCall.result ? (
        <div class="border-t border-slate-200/80 bg-white px-3 py-2">
          <div class="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span class="font-medium text-slate-600">Result</span>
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
                      <td class="px-2 py-1 text-slate-800">{cell}</td>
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
  if (msg.role === "user") {
    return (
      <article
        id={domId}
        class="ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-slate-900 px-4 py-2.5 text-sm leading-relaxed text-white">
        <div class="whitespace-pre-wrap">{msg.content}</div>
      </article>
    );
  }

  return (
    <article
      id={domId}
      class="mr-auto w-full max-w-[92%] rounded-2xl rounded-bl-sm border border-slate-200/80 bg-white px-4 py-3 text-sm text-slate-800 shadow-2xs">
      {msg.status === "streaming" || msg.status === "stopped" || msg.status === "error" ? (
        <div class="mb-1.5 flex items-center gap-1.5">
          {msg.status === "streaming" ? (
            <span class="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium text-brand-dark">
              <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-brand"></span>
              streaming
            </span>
          ) : null}
          {msg.status === "stopped" ? (
            <span class="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
              stopped
            </span>
          ) : null}
          {msg.status === "error" ? (
            <span class="rounded-full bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-medium text-rose-700 ring-1 ring-rose-200">
              error
            </span>
          ) : null}
        </div>
      ) : null}

      {msg.thinkingSteps.length > 0 ? (
        <ThinkingTrace messageId={msg.id} steps={msg.thinkingSteps} />
      ) : null}

      <div class="whitespace-pre-wrap leading-relaxed">
        {msg.content || (msg.status === "streaming" ? "Thinking..." : "")}
      </div>

      {msg.toolCall ? <ToolCallCard toolCall={msg.toolCall} /> : null}
    </article>
  );
}

export function AttachmentChips({
  upload,
  attachedFiles,
}: {
  upload: UploadConfig | undefined;
  attachedFiles: AttachedContextFile[];
}) {
  const uploadConfigErrors = upload ? uploadErrors(upload) : [];
  const entries = upload?.entries ?? [];
  if (uploadConfigErrors.length === 0 && entries.length === 0 && attachedFiles.length === 0) {
    return null;
  }

  return (
    <div class="mb-2.5 flex flex-wrap items-center gap-1.5">
      {uploadConfigErrors.map((err) => (
        <span class="rounded-md bg-rose-50 px-2 py-0.5 text-xs text-rose-700">
          {uploadErrorToString(err)}
        </span>
      ))}

      {entries.map((entry) => (
        <span
          id={`ctx-entry-${entry.ref}`}
          class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-700">
          <span class="font-medium">{entry.name}</span>
          <span class="font-mono text-[10px] text-slate-400">{entry.progress}%</span>
          {upload
            ? uploadErrors(upload, entry).map((err) => (
                <span class="text-[10px] text-rose-600">{uploadErrorToString(err)}</span>
              ))
            : null}
          <button
            type="button"
            phx-click="cancel-upload"
            phx-value-ref={entry.ref}
            aria-label={`Cancel ${entry.name}`}
            class="border-0 bg-transparent p-0 text-xs text-slate-400 shadow-none hover:text-rose-600">
            ×
          </button>
        </span>
      ))}

      {attachedFiles.map((file) => (
        <span
          id={`attached-${file.id}`}
          class="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-teal-50/70 px-2.5 py-0.5 text-xs font-medium text-brand-dark">
          <span>{file.name}</span>
          <button
            type="button"
            phx-click="remove-context-file"
            phx-value-id={file.id}
            aria-label={`Remove ${file.name}`}
            class="border-0 bg-transparent p-0 text-xs text-brand-dark/70 shadow-none hover:text-rose-600">
            ×
          </button>
        </span>
      ))}
    </div>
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
    <footer class="border-t border-slate-200/80 bg-white px-4 py-3">
      <div class="mb-2.5 flex flex-wrap items-center gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <button
            type="button"
            phx-click="quick-prompt"
            phx-value-prompt={q}
            disabled={ctx.isStreaming}
            class="rounded-full border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-xs font-medium text-slate-600 shadow-none hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50">
            {q}
          </button>
        ))}
      </div>

      <AttachmentChips upload={upload} attachedFiles={ctx.attachedFiles} />

      <div class="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/60 px-2 py-1.5 focus-within:border-brand focus-within:bg-white focus-within:ring-2 focus-within:ring-brand/20">
        {upload ? (
          <form
            id="agent-upload-form"
            phx-change="validate-upload"
            phx-submit="attach-files"
            class="flex shrink-0 items-center gap-1">
            <label
              for={upload.ref}
              title="Attach file"
              aria-label="Attach file"
              class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                class="h-4 w-4">
                <path
                  fill-rule="evenodd"
                  d="M15.621 4.379a3 3 0 0 0-4.242 0l-7 7a3 3 0 0 0 4.241 4.243h.001l.497-.5a.75.75 0 0 1 1.064 1.057l-.498.501-.002.002a4.5 4.5 0 0 1-6.364-6.364l7-7a4.5 4.5 0 0 1 6.368 6.36l-3.455 3.553A2.625 2.625 0 1 1 9.52 9.52l3.45-3.451a.75.75 0 1 1 1.061 1.06l-3.45 3.451a1.125 1.125 0 0 0 1.587 1.595l3.454-3.553a3 3 0 0 0 0-4.242Z"
                  clip-rule="evenodd"
                />
              </svg>
              <LiveFileInput upload={upload} class="sr-only" />
            </label>
            {upload.entries.length > 0 ? (
              <button
                id="attach-context-submit"
                type="submit"
                class="rounded-lg border border-brand/30 bg-teal-50 px-2 py-1 text-xs font-semibold text-brand-dark hover:bg-teal-100">
                Attach ({upload.entries.length})
              </button>
            ) : null}
          </form>
        ) : null}

        <form
          id="agent-prompt-form"
          phx-change="draft-change"
          phx-submit="send-prompt"
          class="flex min-w-0 flex-1 items-center gap-2">
          <input id="agent-openrouter-key-hidden" type="hidden" name="api_key" value="" />
          <input
            id="agent-prompt-input"
            type="text"
            name="prompt"
            value={ctx.promptDraft}
            placeholder={
              ctx.awaitingApproval ? "Approve or deny above, or message..." : "Message..."
            }
            class="min-w-0 flex-1 border-0 bg-transparent px-1 py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
          />
          {ctx.isStreaming ? (
            <button
              id="agent-stop-btn"
              type="button"
              phx-click="stop-stream"
              class="rounded-xl border border-rose-600 bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:border-rose-700 hover:bg-rose-700">
              Stop
            </button>
          ) : (
            <button
              id="agent-send-btn"
              type="submit"
              class="rounded-xl border border-brand bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark">
              Send
            </button>
          )}
        </form>
      </div>
    </footer>
  );
}
