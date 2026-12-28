import { createLiveView, SingleProcessPubSub, type PubSub } from "liveviewjs";
import { AgentHeader, AgentMessageBubble, AgentModeStrips, PromptComposer } from "./components";
import {
  createInitialAgentContext,
  createResetMessage,
  createStoppedMessage,
  createUserMessage,
  createWebGpuDraftMessage,
  createWebGpuNotReadyMessage,
  createWelcomeMessage,
  makeShortId,
  nowTimeLabel,
  prepareDemoTurn,
  prepareToolResolutionTurn,
} from "./demoAgent";
import {
  buildOpenRouterSystemPrompt,
  createOpenRouterMissingKeyMessage,
  OPENROUTER_UNAVAILABLE_ERROR,
  prepareOpenRouterTurn,
} from "./openRouter";
import type {
  ActiveTurnMemory,
  AgentChatContext,
  AgentChatEvents,
  AgentChatInfos,
  AgentMessage,
  AgentMode,
  AttachedContextFile,
  StreamPatchEmitter,
} from "./types";

export type {
  AgentActivityNotice,
  AgentChatContext,
  AgentChatEvents,
  AgentChatInfos,
  AgentMessage,
  AgentMode,
  AgentToolCall,
  AttachedContextFile,
  PendingApprovalPlan,
  SimulatedQueryResult,
  ToolCallStatus,
  WebGpuStatus,
} from "./types";

const AGENT_ACTIVITY_TOPIC = "showcase:agent-chat:activity";
const defaultAgentPubSub = new SingleProcessPubSub({ isolated: true });

export function createAgentChatLiveView(pubSub: PubSub = defaultAgentPubSub) {
  // Per-socket ephemeral turn state (cleared on terminate; completed messages live only in DOM streams)
  const turnStateBySocket = new Map<string, ActiveTurnMemory>();

  function getTurnMemory(socketId: string): ActiveTurnMemory {
    let mem = turnStateBySocket.get(socketId);
    if (!mem) {
      mem = { nextMsgSeq: 2 };
      turnStateBySocket.set(socketId, mem);
    }
    return mem;
  }

  async function publishActivity(actor: string, summary: string, mode: AgentMode): Promise<void> {
    await pubSub.broadcast<AgentChatInfos>(AGENT_ACTIVITY_TOPIC, {
      type: "agent_activity",
      id: makeShortId("act"),
      actor,
      summary,
      mode,
      at: nowTimeLabel(),
    });
  }

  return createLiveView<AgentChatContext, AgentChatEvents, AgentChatInfos>({
    async mount(socket) {
      socket.pageTitle("Agent Chat");
      socket.assign(createInitialAgentContext(socket.id));
      socket.stream<AgentMessage>("messages", [createWelcomeMessage()]);
      await socket.allowUpload("context_files", {
        accept: [".txt", ".md", ".json", ".csv", ".sql", ".ts"],
        max_entries: 2,
        max_file_size: 256 * 1024,
        auto_upload: true,
      });
      if (socket.connected) await socket.subscribe(AGENT_ACTIVITY_TOPIC);
    },

    async handleEvent(event, socket) {
      const mem = getTurnMemory(socket.id);
      const emitPatch: StreamPatchEmitter = (patch) =>
        socket.sendInfo({ type: "stream_patch", ...patch });
      const insertActive = (msg: AgentMessage) => {
        mem.activeMessage = msg;
        socket.streamInsert<AgentMessage>("messages", msg, { at: -1 });
      };

      switch (event.type) {
        case "set-mode": {
          const nextMode: AgentMode =
            event.mode === "openrouter" || event.mode === "webgpu" ? event.mode : "demo";
          socket.cancelAsync("agent_turn");
          if (socket.context.mode === "webgpu" && socket.context.isStreaming) {
            socket.pushEvent({ type: "webgpu-abort" });
          }
          mem.pendingPlan = undefined;
          socket.assign({
            mode: nextMode,
            isStreaming: false,
            awaitingApproval: false,
            openRouterError: null,
          });
          return;
        }
        case "draft-change":
          socket.assign({ promptDraft: event.prompt ?? "" });
          return;
        case "validate-upload":
          return;
        case "cancel-upload":
          await socket.cancelUpload("context_files", event.ref);
          return;
        case "attach-files": {
          const newlyAttached = await socket.consumeUploadedEntries(
            "context_files",
            async (meta, entry): Promise<AttachedContextFile> => {
              const rawText = await meta.readText();
              return {
                id: makeShortId("file"),
                name: entry.name,
                size: entry.size,
                charCount: rawText.length,
                excerpt: rawText.trim().slice(0, 2000),
              };
            }
          );
          if (newlyAttached.length > 0) {
            socket.assign({
              attachedFiles: [...socket.context.attachedFiles, ...newlyAttached].slice(-3),
            });
            await publishActivity(
              socket.context.actorLabel,
              `attached ${newlyAttached.map((f) => f.name).join(", ")}`,
              socket.context.mode
            );
          }
          return;
        }
        case "remove-context-file":
          socket.assign({
            attachedFiles: socket.context.attachedFiles.filter((f) => f.id !== event.id),
          });
          return;
        case "clear-chat": {
          socket.cancelAsync("agent_turn");
          if (socket.context.mode === "webgpu" && socket.context.isStreaming) {
            socket.pushEvent({ type: "webgpu-abort" });
          }
          mem.activeMessage = undefined;
          mem.pendingPlan = undefined;
          const resetMsg = createResetMessage(`msg-reset-${mem.nextMsgSeq++}`, socket.context.mode);
          socket.stream<AgentMessage>("messages", [resetMsg], { reset: true });
          socket.assign({
            isStreaming: false,
            awaitingApproval: false,
            openRouterError: null,
            turnCount: 0,
          });
          return;
        }
        case "stop-stream": {
          socket.cancelAsync("agent_turn");
          if (socket.context.mode === "webgpu") socket.pushEvent({ type: "webgpu-abort" });
          if (mem.activeMessage?.status === "streaming") {
            insertActive(createStoppedMessage(mem.activeMessage));
          }
          socket.assign({ isStreaming: false, awaitingApproval: false });
          await publishActivity(
            socket.context.actorLabel,
            "stopped active generation mid-stream",
            socket.context.mode
          );
          return;
        }
        case "webgpu-status":
          socket.assign({
            webGpuStatus: event.status,
            webGpuProgress:
              typeof event.progress === "number" ? event.progress : socket.context.webGpuProgress,
            webGpuMessage: event.message ?? socket.context.webGpuMessage,
          });
          return;
        case "webgpu-chunk":
          if (mem.activeMessage?.id === event.messageId) {
            insertActive({
              ...mem.activeMessage,
              content: mem.activeMessage.content + event.delta,
              status: "streaming",
            });
          }
          return;
        case "webgpu-done":
          if (mem.activeMessage?.id === event.messageId) {
            insertActive({ ...mem.activeMessage, status: event.stopped ? "stopped" : "complete" });
          }
          socket.assign({ isStreaming: false });
          return;
        case "webgpu-error":
          if (mem.activeMessage?.id === event.messageId) {
            insertActive({ ...mem.activeMessage, content: event.error, status: "error" });
          }
          socket.assign({ isStreaming: false, webGpuStatus: "error", webGpuMessage: event.error });
          return;
        case "approve-tool":
        case "deny-tool": {
          const plan = mem.pendingPlan;
          const activeMsg = mem.activeMessage;
          if (!plan || !activeMsg || activeMsg.id !== plan.messageId) return;
          const approved = event.type === "approve-tool";
          mem.pendingPlan = undefined;
          const turn = prepareToolResolutionTurn(activeMsg, plan, approved, mem, emitPatch);
          insertActive(turn.streamingMessage);
          socket.assign({ isStreaming: true, awaitingApproval: false });
          await publishActivity(
            socket.context.actorLabel,
            approved ? `approved tool ${plan.toolCall.name}` : `denied tool ${plan.toolCall.name}`,
            "demo"
          );
          socket.startAsync("agent_turn", turn.run);
          return;
        }
        case "send-prompt":
        case "quick-prompt":
        case "retry-last": {
          const promptText =
            event.type === "retry-last"
              ? (socket.context.lastPrompt ?? "").trim()
              : (event.prompt ?? socket.context.promptDraft ?? "").trim();
          if (!promptText) return;

          const mode = socket.context.mode;
          const apiKey =
            event.type === "send-prompt" || event.type === "retry-last"
              ? (event.api_key ?? "").trim()
              : "";

          socket.cancelAsync("agent_turn");
          mem.pendingPlan = undefined;
          if (event.type !== "retry-last") {
            socket.streamInsert<AgentMessage>(
              "messages",
              createUserMessage(`msg-${mem.nextMsgSeq++}`, mode, promptText),
              { at: -1 }
            );
          }

          const assistantId = `msg-${mem.nextMsgSeq++}`;
          const attachedFiles = socket.context.attachedFiles;
          socket.assign({
            promptDraft: "",
            lastPrompt: promptText,
            openRouterError: null,
            awaitingApproval: false,
            turnCount: socket.context.turnCount + 1,
          });
          await publishActivity(
            socket.context.actorLabel,
            `prompted "${promptText.slice(0, 42)}${promptText.length > 42 ? "..." : ""}"`,
            mode
          );

          if (mode === "demo") {
            const turn = prepareDemoTurn(assistantId, promptText, attachedFiles, mem, emitPatch);
            insertActive(turn.initialMessage);
            socket.assign({ isStreaming: true });
            socket.startAsync("agent_turn", turn.run);
            return;
          }
          if (mode === "openrouter") {
            if (!apiKey) {
              insertActive(createOpenRouterMissingKeyMessage(assistantId));
              socket.assign({ isStreaming: false, openRouterError: OPENROUTER_UNAVAILABLE_ERROR });
              return;
            }
            const turn = prepareOpenRouterTurn(
              assistantId,
              apiKey,
              promptText,
              attachedFiles,
              mem,
              emitPatch
            );
            insertActive(turn.initialMessage);
            socket.assign({ isStreaming: true, openRouterError: null });
            socket.startAsync("agent_turn", turn.run);
            return;
          }
          if (socket.context.webGpuStatus !== "ready") {
            insertActive(createWebGpuNotReadyMessage(assistantId, socket.context.webGpuStatus));
            socket.assign({ isStreaming: false });
            return;
          }
          insertActive(createWebGpuDraftMessage(assistantId));
          socket.assign({ isStreaming: true });
          socket.pushEvent({
            type: "webgpu-generate",
            messageId: assistantId,
            prompt: promptText,
            systemPrompt: buildOpenRouterSystemPrompt(attachedFiles),
          });
        }
      }
    },

    handleInfo(info, socket) {
      if (info.type === "stream_patch") {
        socket.streamInsert<AgentMessage>("messages", info.message, { at: -1 });
        socket.assign({
          isStreaming: info.isStreaming,
          awaitingApproval: info.awaitingApproval,
          ...(info.openRouterError !== undefined ? { openRouterError: info.openRouterError } : {}),
        });
      } else if (info.type === "agent_activity") {
        socket.assign({
          activityNotices: [
            { id: info.id, actor: info.actor, summary: info.summary, mode: info.mode, at: info.at },
            ...socket.context.activityNotices,
          ].slice(0, 4),
        });
      }
    },

    handleAsync(_name, outcome, socket) {
      if (!outcome.ok && socket.context.isStreaming) socket.assign({ isStreaming: false });
    },

    terminate(id) {
      turnStateBySocket.delete(id);
    },

    render(ctx, meta) {
      return (
        <section
          id="agent-chat-studio"
          phx-hook="AgentByokHook"
          class="min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
          <AgentHeader mode={ctx.mode} />
          <AgentModeStrips ctx={ctx} />
          <div
            id="agent-messages-scroll"
            phx-hook="AgentAutoScrollHook"
            class="max-h-[540px] min-h-[320px] min-w-0 overflow-y-auto overflow-x-hidden bg-slate-50/40 px-3.5 py-4 sm:px-5 sm:py-5">
            <div id="agent-messages" phx-update="stream" class="flex min-w-0 flex-col gap-4">
              {meta.streams.messages.map(([domId, msg]: [string, AgentMessage]) => (
                <AgentMessageBubble domId={domId} msg={msg} />
              ))}
            </div>
          </div>
          <PromptComposer ctx={ctx} upload={meta.uploads.context_files} />
        </section>
      );
    },
  });
}

export const agentChatLiveView = createAgentChatLiveView();
