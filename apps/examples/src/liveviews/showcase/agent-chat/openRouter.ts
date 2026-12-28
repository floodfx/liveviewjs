import { nowTimeLabel } from "./demoAgent";
import type {
  ActiveTurnMemory,
  AgentMessage,
  AttachedContextFile,
  StreamPatchEmitter,
} from "./types";

export const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
export const OPENROUTER_MODEL = "openrouter/free";
export const OPENROUTER_UNAVAILABLE_ERROR = "OpenRouter API unavailable — check key or connection";

export function createOpenRouterMissingKeyMessage(id: string): AgentMessage {
  return {
    id,
    role: "assistant",
    mode: "openrouter",
    content:
      "Missing OpenRouter API key. Paste your key in the BYOK input above (kept strictly in browser sessionStorage) and click Retry.",
    thinkingSteps: ["Aborted request: no BYOK API key supplied in browser sessionStorage."],
    status: "error",
    timestamp: nowTimeLabel(),
  };
}

export function createOpenRouterInitialMessage(id: string): AgentMessage {
  return {
    id,
    role: "assistant",
    mode: "openrouter",
    content: "",
    thinkingSteps: [`Connecting to ${OPENROUTER_ENDPOINT} (${OPENROUTER_MODEL}) via SSE...`],
    status: "streaming",
    timestamp: nowTimeLabel(),
  };
}

export function buildOpenRouterSystemPrompt(attachedFiles: AttachedContextFile[]): string {
  const base =
    "You are a concise, technically sharp AI engineering assistant running inside the LiveViewJS Agent Chat Studio showcase. Keep answers structured, crisp, and actionable.";
  if (attachedFiles.length === 0) {
    return base;
  }
  const snippets = attachedFiles
    .map((f) => `--- File: ${f.name} (${f.charCount} chars) ---\n${f.excerpt}`)
    .join("\n\n");
  return `${base}\n\nUser-attached file context:\n${snippets}`;
}

export async function streamOpenRouterCompletion(params: {
  apiKey: string;
  promptText: string;
  systemPrompt: string;
  initialMessage: AgentMessage;
  mem: ActiveTurnMemory;
  signal: AbortSignal;
  emitPatch: StreamPatchEmitter;
}): Promise<void> {
  const { apiKey, promptText, systemPrompt, initialMessage, mem, signal, emitPatch } = params;
  let current = initialMessage;
  try {
    const response = await fetch(OPENROUTER_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "X-Title": "LiveViewJS Agent Chat Studio",
      },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        stream: true,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: promptText },
        ],
      }),
      signal,
    });

    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      if (signal.aborted) {
        await reader.cancel();
        return;
      }
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{
              delta?: { content?: string; reasoning?: string };
            }>;
          };
          const delta = parsed.choices?.[0]?.delta;
          if (!delta) continue;
          const nextThinking =
            typeof delta.reasoning === "string" && delta.reasoning.length > 0
              ? [...current.thinkingSteps, delta.reasoning]
              : current.thinkingSteps;
          const nextContent =
            typeof delta.content === "string" ? current.content + delta.content : current.content;
          if (nextContent !== current.content || nextThinking !== current.thinkingSteps) {
            current = {
              ...current,
              content: nextContent,
              thinkingSteps: nextThinking,
              status: "streaming",
            };
            mem.activeMessage = current;
            emitPatch({
              message: current,
              isStreaming: true,
              awaitingApproval: false,
            });
          }
        } catch {
          // Ignore non-JSON SSE keepalive comments
        }
      }
    }

    const completed: AgentMessage = {
      ...current,
      status: "complete",
      content:
        current.content.trim().length > 0
          ? current.content
          : "(OpenRouter returned an empty completion.)",
    };
    mem.activeMessage = completed;
    emitPatch({
      message: completed,
      isStreaming: false,
      awaitingApproval: false,
    });
  } catch (err) {
    if (signal.aborted || (err instanceof Error && err.name === "AbortError")) {
      return;
    }
    const detail = err instanceof Error ? err.message : String(err);
    const failed: AgentMessage = {
      ...current,
      status: "error",
      content: `${OPENROUTER_UNAVAILABLE_ERROR} (${detail})`,
      thinkingSteps: [...current.thinkingSteps, `Request failed: ${detail}`],
    };
    mem.activeMessage = failed;
    emitPatch({
      message: failed,
      isStreaming: false,
      awaitingApproval: false,
      openRouterError: OPENROUTER_UNAVAILABLE_ERROR,
    });
  }
}

export function prepareOpenRouterTurn(
  assistantId: string,
  apiKey: string,
  promptText: string,
  attachedFiles: AttachedContextFile[],
  mem: ActiveTurnMemory,
  emitPatch: StreamPatchEmitter
): { initialMessage: AgentMessage; run: (signal: AbortSignal) => Promise<void> } {
  const initialMessage = createOpenRouterInitialMessage(assistantId);
  const systemPrompt = buildOpenRouterSystemPrompt(attachedFiles);
  return {
    initialMessage,
    run: (signal) =>
      streamOpenRouterCompletion({
        apiKey,
        promptText,
        systemPrompt,
        initialMessage,
        mem,
        signal,
        emitPatch,
      }),
  };
}
