import {
  createLiveView,
  JS,
  LiveFileInput,
  SingleProcessPubSub,
  uploadErrors,
  uploadErrorToString,
  type PubSub,
} from "liveviewjs";

export type AgentMode = "demo" | "openrouter" | "webgpu";

export type ToolCallStatus = "awaiting_approval" | "running" | "completed" | "denied";

export interface SimulatedQueryResult {
  columns: string[];
  rows: string[][];
  durationMs: string;
  rowCount: number;
}

export interface AgentToolCall {
  id: string;
  name: string;
  description: string;
  sql: string;
  status: ToolCallStatus;
  result?: SimulatedQueryResult;
}

export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  mode: AgentMode;
  content: string;
  thinkingSteps: string[];
  toolCall?: AgentToolCall;
  status: "complete" | "streaming" | "awaiting_approval" | "stopped" | "error";
  timestamp: string;
}

export interface AttachedContextFile {
  id: string;
  name: string;
  size: number;
  excerpt: string;
  charCount: number;
}

export interface AgentActivityNotice {
  id: string;
  actor: string;
  summary: string;
  mode: AgentMode;
  at: string;
}

export type WebGpuStatus = "idle" | "loading" | "ready" | "unsupported" | "error";

export interface PendingApprovalPlan {
  messageId: string;
  prompt: string;
  toolCall: AgentToolCall;
  phase2Thinking: string[];
  approvedTokens: string[];
  deniedTokens: string[];
  queryResult: SimulatedQueryResult;
}

export type AgentChatContext = {
  mode: AgentMode;
  actorLabel: string;
  promptDraft: string;
  isStreaming: boolean;
  awaitingApproval: boolean;
  openRouterError: string | null;
  lastPrompt: string | null;
  webGpuStatus: WebGpuStatus;
  webGpuProgress: number;
  webGpuMessage: string;
  attachedFiles: AttachedContextFile[];
  activityNotices: AgentActivityNotice[];
  turnCount: number;
};

export type AgentChatEvents =
  | { type: "set-mode"; mode: AgentMode }
  | { type: "draft-change"; prompt?: string }
  | { type: "quick-prompt"; prompt: string }
  | { type: "send-prompt"; prompt?: string; api_key?: string }
  | { type: "retry-last"; api_key?: string }
  | { type: "approve-tool" }
  | { type: "deny-tool" }
  | { type: "stop-stream" }
  | { type: "clear-chat" }
  | { type: "validate-upload" }
  | { type: "attach-files" }
  | { type: "cancel-upload"; ref: string }
  | { type: "remove-context-file"; id: string }
  | { type: "webgpu-status"; status: WebGpuStatus; progress?: number; message?: string }
  | { type: "webgpu-chunk"; messageId: string; delta: string }
  | { type: "webgpu-done"; messageId: string; stopped?: boolean }
  | { type: "webgpu-error"; messageId: string; error: string };

export type AgentChatInfos =
  | {
      type: "stream_patch";
      message: AgentMessage;
      isStreaming: boolean;
      awaitingApproval: boolean;
      openRouterError?: string | null;
    }
  | {
      type: "agent_activity";
      id: string;
      actor: string;
      summary: string;
      mode: AgentMode;
      at: string;
    };

const AGENT_ACTIVITY_TOPIC = "showcase:agent-chat:activity";
const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_MODEL = "openrouter/free";

const defaultAgentPubSub = new SingleProcessPubSub({ isolated: true });

const QUICK_PROMPTS = [
  "Analyze Q4 revenue anomalies by region",
  "Audit slowest SQLite queries and indexes",
  "Summarize attached context & recommend next steps",
] as const;

interface ActiveTurnMemory {
  activeMessage?: AgentMessage;
  pendingPlan?: PendingApprovalPlan;
  nextMsgSeq: number;
}

function nowTimeLabel(): string {
  const d = new Date();
  return d.toISOString().slice(11, 19);
}

function makeShortId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function splitIntoStreamChunks(text: string, wordsPerChunk: number = 3): string[] {
  const tokens = text.split(/(\s+)/);
  const chunks: string[] = [];
  let buf = "";
  let wordCount = 0;
  for (const tok of tokens) {
    buf += tok;
    if (tok.trim().length > 0) {
      wordCount += 1;
    }
    if (wordCount >= wordsPerChunk) {
      chunks.push(buf);
      buf = "";
      wordCount = 0;
    }
  }
  if (buf.length > 0) {
    chunks.push(buf);
  }
  return chunks;
}

function buildDeterministicPlan(
  messageId: string,
  prompt: string,
  attachedFiles: AttachedContextFile[]
): {
  phase1Thinking: string[];
  phase1Tokens: string[];
  plan: PendingApprovalPlan;
} {
  const lower = prompt.toLowerCase();
  const hasFiles = attachedFiles.length > 0;
  const fileSummary = hasFiles
    ? ` Attached context (${attachedFiles.map((f) => f.name).join(", ")}) will be cross-referenced.`
    : "";

  if (lower.includes("sql") || lower.includes("index") || lower.includes("slow")) {
    const sql =
      "SELECT query_name, calls, ROUND(avg_ms, 2) AS avg_ms, index_used\n" +
      "FROM telemetry_queries\n" +
      "WHERE avg_ms > 12.0\n" +
      "ORDER BY avg_ms DESC\n" +
      "LIMIT 4;";
    const queryResult: SimulatedQueryResult = {
      columns: ["query_name", "calls", "avg_ms", "index_used"],
      rows: [
        ["orders_by_region_scan", "1,420", "48.6", "FULL SCAN"],
        ["session_events_lookup", "8,912", "29.4", "idx_events_ts"],
        ["invoice_line_rollup", "642", "19.1", "FULL SCAN"],
        ["workspace_member_join", "3,104", "13.7", "idx_org_user"],
      ],
      durationMs: "1.4 ms",
      rowCount: 4,
    };
    const toolCall: AgentToolCall = {
      id: makeShortId("tool"),
      name: "sqlite_query",
      description: "Inspect slow query telemetry in local SQLite read-only replica",
      sql,
      status: "awaiting_approval",
    };
    return {
      phase1Thinking: [
        `Parsed intent: SQLite performance & index audit for "${prompt}".`,
        "Identified read-only telemetry table `telemetry_queries` with latency histograms.",
        "Requesting human approval before executing SQL tool call against the dataset.",
      ],
      phase1Tokens: splitIntoStreamChunks(
        `I can diagnose the slow SQLite queries directly from the telemetry snapshot.${fileSummary} Please approve the read-only query below so I can inspect the execution timings and missing indexes.`
      ),
      plan: {
        messageId,
        prompt,
        toolCall,
        queryResult,
        phase2Thinking: [
          "Tool approved and executed in 1.4 ms (4 slow queries returned).",
          "Detected 2 full table scans (`orders_by_region_scan` at 48.6 ms and `invoice_line_rollup` at 19.1 ms).",
          "Formulating prioritized composite index recommendations with expected latency impact.",
        ],
        approvedTokens: splitIntoStreamChunks(
          `\n\nAudit complete — 2 queries are performing full table scans:\n` +
            `1. orders_by_region_scan (48.6 ms avg, 1,420 calls): add CREATE INDEX idx_orders_region_quarter ON orders(region, quarter) to cut p95 latency below 3 ms.\n` +
            `2. invoice_line_rollup (19.1 ms avg, 642 calls): add a covering index on invoice_lines(invoice_id, amount_cents) to avoid heap lookups.\n` +
            (hasFiles
              ? `3. Attached context (${attachedFiles[0].name}, ${attachedFiles[0].charCount} chars) confirms these endpoints sit on the critical request path.`
              : `3. Both indexes are safe to roll out online with zero downtime on SQLite WAL mode.`)
        ),
        deniedTokens: splitIntoStreamChunks(
          `\n\nTool execution denied — no SQL query was run. Without live telemetry, start by running EXPLAIN QUERY PLAN on your highest-frequency endpoints and check for SCAN TABLE lines on columns used in WHERE or ORDER BY clauses.`
        ),
      },
    };
  }

  const sql =
    "SELECT region, COUNT(*) AS orders,\n" +
    "       ROUND(SUM(revenue_cents) / 100.0, 2) AS revenue_usd,\n" +
    "       ROUND(AVG(delta_pct), 1) AS qoq_delta_pct\n" +
    "FROM quarterly_metrics\n" +
    "WHERE quarter = '2026-Q4'\n" +
    "GROUP BY region\n" +
    "ORDER BY revenue_usd DESC;";

  const queryResult: SimulatedQueryResult = {
    columns: ["region", "orders", "revenue_usd", "qoq_delta_pct"],
    rows: [
      ["North America", "4,812", "$384,920.00", "+18.4%"],
      ["Europe", "3,290", "$249,410.50", "+11.2%"],
      ["APAC", "2,104", "$141,880.00", "-6.8%"],
      ["LATAM", "986", "$64,310.25", "+24.1%"],
    ],
    durationMs: "1.8 ms",
    rowCount: 4,
  };

  const toolCall: AgentToolCall = {
    id: makeShortId("tool"),
    name: "sqlite_query",
    description: "Run read-only SQLite aggregation across Q4 regional metrics",
    sql,
    status: "awaiting_approval",
  };

  const contextNote = hasFiles
    ? ` Cross-checking attached file "${attachedFiles[0].name}" (${
        attachedFiles[0].charCount
      } chars): "${attachedFiles[0].excerpt.slice(0, 120)}${
        attachedFiles[0].excerpt.length > 120 ? "..." : ""
      }".`
    : "";

  return {
    phase1Thinking: [
      `Interpreted prompt: "${prompt}".`,
      hasFiles
        ? `Loaded ${attachedFiles.length} attached context file(s) into reasoning window.`
        : "No external files attached; using structured workspace SQLite metrics.",
      "Prepared parameterized read-only SQL query and paused at Human-in-the-Loop approval gate.",
    ],
    phase1Tokens: splitIntoStreamChunks(
      `I have prepared a read-only SQLite query to gather the regional Q4 breakdown and flag anomalies.${fileSummary} Approve the tool call below to execute it, or deny it for a high-level checklist instead.`
    ),
    plan: {
      messageId,
      prompt,
      toolCall,
      queryResult,
      phase2Thinking: [
        "Human approval granted — executed `sqlite_query` in 1.8 ms across 4 regions.",
        "Detected primary anomaly: APAC declined -6.8% QoQ while North America (+18.4%) and LATAM (+24.1%) accelerated.",
        "Synthesizing concise executive summary and recommended follow-up actions.",
      ],
      approvedTokens: splitIntoStreamChunks(
        `\n\nFindings from the Q4 SQLite snapshot ($840,520.75 total across 11,192 orders):\n` +
          `• Anomaly detected in APAC (-6.8% QoQ, $141.88k) — checkout retries spiked after regional gateway timeout changes.\n` +
          `• Standout growth in LATAM (+24.1% QoQ) and North America (+18.4% QoQ), driven by enterprise annual renewals.\n` +
          `• Recommended next step: enable regional retry backoff for APAC webhooks and promote the annual plan experiment globally.` +
          contextNote
      ),
      deniedTokens: splitIntoStreamChunks(
        `\n\nUnderstood — I skipped the SQLite query. To investigate anomalies manually, compare conversion funnel drop-off by region, segment renewal vs. net-new revenue, and inspect payment gateway error spikes.` +
          contextNote
      ),
    },
  };
}

function buildOpenRouterSystemPrompt(attachedFiles: AttachedContextFile[]): string {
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
      socket.pageTitle("AI Agent Chat Studio");

      const actorLabel = `Session-${socket.id.slice(-4).toUpperCase()}`;
      socket.assign({
        mode: "demo",
        actorLabel,
        promptDraft: "",
        isStreaming: false,
        awaitingApproval: false,
        openRouterError: null,
        lastPrompt: null,
        webGpuStatus: "idle",
        webGpuProgress: 0,
        webGpuMessage: "Click Load SmolLM2-360M to check WebGPU availability and load locally.",
        attachedFiles: [],
        activityNotices: [],
        turnCount: 0,
      });

      const welcomeMessage: AgentMessage = {
        id: "msg-welcome",
        role: "assistant",
        mode: "demo",
        content:
          "Welcome to the LiveViewJS Agent Chat Studio. Try Instant Demo (0ms) for a deterministic multi-step reasoning trace, SQLite tool-call approval gate, and AbortSignal mid-stream Stop — or switch to OpenRouter (BYOK) or Local WebGPU.",
        thinkingSteps: [
          "Initialized O(1) LiveView stream `messages` for zero-retention message rendering.",
          "Configured `<LiveFileInput>` for optional UTF-8 context attachments and PubSub activity notices.",
          "Ready for Instant Demo, OpenRouter SSE streaming, or on-demand WebGPU inference.",
        ],
        status: "complete",
        timestamp: nowTimeLabel(),
      };

      socket.stream<AgentMessage>("messages", [welcomeMessage]);

      await socket.allowUpload("context_files", {
        accept: [".txt", ".md", ".json", ".csv", ".sql", ".ts"],
        max_entries: 2,
        max_file_size: 256 * 1024,
        auto_upload: true,
      });

      if (socket.connected) {
        await socket.subscribe(AGENT_ACTIVITY_TOPIC);
      }
    },

    async handleEvent(event, socket) {
      const mem = getTurnMemory(socket.id);

      if (event.type === "set-mode") {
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

      if (event.type === "draft-change") {
        socket.assign({ promptDraft: event.prompt ?? "" });
        return;
      }

      if (event.type === "validate-upload") {
        return;
      }

      if (event.type === "cancel-upload") {
        await socket.cancelUpload("context_files", event.ref);
        return;
      }

      if (event.type === "attach-files") {
        const newlyAttached = await socket.consumeUploadedEntries(
          "context_files",
          async (meta, entry) => {
            const rawText = await meta.readText();
            const trimmed = rawText.trim();
            const attached: AttachedContextFile = {
              id: makeShortId("file"),
              name: entry.name,
              size: entry.size,
              charCount: rawText.length,
              excerpt: trimmed.slice(0, 2000),
            };
            return attached;
          }
        );
        if (newlyAttached.length > 0) {
          const combined = [...socket.context.attachedFiles, ...newlyAttached].slice(-3);
          socket.assign({ attachedFiles: combined });
          await publishActivity(
            socket.context.actorLabel,
            `attached ${newlyAttached.map((f) => f.name).join(", ")}`,
            socket.context.mode
          );
        }
        return;
      }

      if (event.type === "remove-context-file") {
        socket.assign({
          attachedFiles: socket.context.attachedFiles.filter((f) => f.id !== event.id),
        });
        return;
      }

      if (event.type === "clear-chat") {
        socket.cancelAsync("agent_turn");
        if (socket.context.mode === "webgpu" && socket.context.isStreaming) {
          socket.pushEvent({ type: "webgpu-abort" });
        }
        mem.activeMessage = undefined;
        mem.pendingPlan = undefined;
        const resetMsg: AgentMessage = {
          id: `msg-reset-${mem.nextMsgSeq++}`,
          role: "assistant",
          mode: socket.context.mode,
          content: "Conversation stream reset. Send a prompt to begin a fresh agent turn.",
          thinkingSteps: ["Stream reset with `{ reset: true }` — DOM pruned cleanly."],
          status: "complete",
          timestamp: nowTimeLabel(),
        };
        socket.stream<AgentMessage>("messages", [resetMsg], { reset: true });
        socket.assign({
          isStreaming: false,
          awaitingApproval: false,
          openRouterError: null,
          turnCount: 0,
        });
        return;
      }

      if (event.type === "stop-stream") {
        socket.cancelAsync("agent_turn");
        if (socket.context.mode === "webgpu") {
          socket.pushEvent({ type: "webgpu-abort" });
        }
        if (mem.activeMessage && mem.activeMessage.status === "streaming") {
          const stopped: AgentMessage = {
            ...mem.activeMessage,
            status: "stopped",
            content:
              mem.activeMessage.content.trim().length > 0
                ? mem.activeMessage.content
                : "Generation cancelled before tokens arrived.",
          };
          mem.activeMessage = stopped;
          socket.streamInsert<AgentMessage>("messages", stopped, { at: -1 });
        }
        socket.assign({ isStreaming: false, awaitingApproval: false });
        await publishActivity(
          socket.context.actorLabel,
          "stopped active generation mid-stream",
          socket.context.mode
        );
        return;
      }

      if (event.type === "webgpu-status") {
        socket.assign({
          webGpuStatus: event.status,
          webGpuProgress:
            typeof event.progress === "number" ? event.progress : socket.context.webGpuProgress,
          webGpuMessage: event.message ?? socket.context.webGpuMessage,
        });
        return;
      }

      if (event.type === "webgpu-chunk") {
        if (mem.activeMessage && mem.activeMessage.id === event.messageId) {
          const updated: AgentMessage = {
            ...mem.activeMessage,
            content: mem.activeMessage.content + event.delta,
            status: "streaming",
          };
          mem.activeMessage = updated;
          socket.streamInsert<AgentMessage>("messages", updated, { at: -1 });
        }
        return;
      }

      if (event.type === "webgpu-done") {
        if (mem.activeMessage && mem.activeMessage.id === event.messageId) {
          const finished: AgentMessage = {
            ...mem.activeMessage,
            status: event.stopped ? "stopped" : "complete",
          };
          mem.activeMessage = finished;
          socket.streamInsert<AgentMessage>("messages", finished, { at: -1 });
        }
        socket.assign({ isStreaming: false });
        return;
      }

      if (event.type === "webgpu-error") {
        if (mem.activeMessage && mem.activeMessage.id === event.messageId) {
          const failed: AgentMessage = {
            ...mem.activeMessage,
            content: event.error,
            status: "error",
          };
          mem.activeMessage = failed;
          socket.streamInsert<AgentMessage>("messages", failed, { at: -1 });
        }
        socket.assign({
          isStreaming: false,
          webGpuStatus: "error",
          webGpuMessage: event.error,
        });
        return;
      }

      if (event.type === "approve-tool" || event.type === "deny-tool") {
        const plan = mem.pendingPlan;
        const activeMsg = mem.activeMessage;
        if (!plan || !activeMsg || activeMsg.id !== plan.messageId) {
          return;
        }
        const approved = event.type === "approve-tool";
        mem.pendingPlan = undefined;

        const updatedTool: AgentToolCall = {
          ...plan.toolCall,
          status: approved ? "running" : "denied",
        };
        const streamingMsg: AgentMessage = {
          ...activeMsg,
          toolCall: updatedTool,
          status: "streaming",
        };
        mem.activeMessage = streamingMsg;
        socket.streamInsert<AgentMessage>("messages", streamingMsg, { at: -1 });
        socket.assign({ isStreaming: true, awaitingApproval: false });

        await publishActivity(
          socket.context.actorLabel,
          approved ? `approved tool ${plan.toolCall.name}` : `denied tool ${plan.toolCall.name}`,
          "demo"
        );

        socket.startAsync("agent_turn", async (signal) => {
          let current = streamingMsg;
          try {
            if (approved) {
              await abortableSleep(220, signal);
              current = {
                ...current,
                toolCall: {
                  ...plan.toolCall,
                  status: "completed",
                  result: plan.queryResult,
                },
                thinkingSteps: [...current.thinkingSteps, ...plan.phase2Thinking],
              };
              mem.activeMessage = current;
              socket.sendInfo({
                type: "stream_patch",
                message: current,
                isStreaming: true,
                awaitingApproval: false,
              });
            }

            const chunks = approved ? plan.approvedTokens : plan.deniedTokens;
            for (const chunk of chunks) {
              await abortableSleep(45, signal);
              current = {
                ...current,
                content: current.content + chunk,
                status: "streaming",
              };
              mem.activeMessage = current;
              socket.sendInfo({
                type: "stream_patch",
                message: current,
                isStreaming: true,
                awaitingApproval: false,
              });
            }

            const completed: AgentMessage = { ...current, status: "complete" };
            mem.activeMessage = completed;
            socket.sendInfo({
              type: "stream_patch",
              message: completed,
              isStreaming: false,
              awaitingApproval: false,
            });
          } catch (err) {
            if (signal.aborted || (err instanceof Error && err.name === "AbortError")) {
              return;
            }
            const failed: AgentMessage = {
              ...current,
              status: "error",
              content: `${current.content}\n\n[Error: ${
                err instanceof Error ? err.message : String(err)
              }]`,
            };
            mem.activeMessage = failed;
            socket.sendInfo({
              type: "stream_patch",
              message: failed,
              isStreaming: false,
              awaitingApproval: false,
            });
          }
        });
        return;
      }

      if (
        event.type === "send-prompt" ||
        event.type === "quick-prompt" ||
        event.type === "retry-last"
      ) {
        const promptText =
          event.type === "retry-last"
            ? (socket.context.lastPrompt ?? "").trim()
            : (event.prompt ?? socket.context.promptDraft ?? "").trim();

        if (!promptText) {
          return;
        }

        const mode = socket.context.mode;
        const ephemeralApiKey =
          event.type === "send-prompt" || event.type === "retry-last"
            ? (event.api_key ?? "").trim()
            : "";

        socket.cancelAsync("agent_turn");
        mem.pendingPlan = undefined;

        if (event.type !== "retry-last") {
          const userMsg: AgentMessage = {
            id: `msg-${mem.nextMsgSeq++}`,
            role: "user",
            mode,
            content: promptText,
            thinkingSteps: [],
            status: "complete",
            timestamp: nowTimeLabel(),
          };
          socket.streamInsert<AgentMessage>("messages", userMsg, { at: -1 });
        }

        const assistantId = `msg-${mem.nextMsgSeq++}`;
        const attachedFiles = socket.context.attachedFiles;
        const turnCount = socket.context.turnCount + 1;

        socket.assign({
          promptDraft: "",
          lastPrompt: promptText,
          openRouterError: null,
          awaitingApproval: false,
          turnCount,
        });

        await publishActivity(
          socket.context.actorLabel,
          `prompted "${promptText.slice(0, 42)}${promptText.length > 42 ? "..." : ""}"`,
          mode
        );

        // Mode 1: Instant Demo (0ms deterministic multi-step loop + HITL approval gate)
        if (mode === "demo") {
          const { phase1Thinking, phase1Tokens, plan } = buildDeterministicPlan(
            assistantId,
            promptText,
            attachedFiles
          );
          const initialAssistant: AgentMessage = {
            id: assistantId,
            role: "assistant",
            mode: "demo",
            content: "",
            thinkingSteps: [phase1Thinking[0]],
            status: "streaming",
            timestamp: nowTimeLabel(),
          };
          mem.activeMessage = initialAssistant;
          socket.streamInsert<AgentMessage>("messages", initialAssistant, { at: -1 });
          socket.assign({ isStreaming: true });

          socket.startAsync("agent_turn", async (signal) => {
            let current = initialAssistant;
            try {
              for (let i = 1; i < phase1Thinking.length; i += 1) {
                await abortableSleep(90, signal);
                current = {
                  ...current,
                  thinkingSteps: [...current.thinkingSteps, phase1Thinking[i]],
                };
                mem.activeMessage = current;
                socket.sendInfo({
                  type: "stream_patch",
                  message: current,
                  isStreaming: true,
                  awaitingApproval: false,
                });
              }

              for (const chunk of phase1Tokens) {
                await abortableSleep(45, signal);
                current = {
                  ...current,
                  content: current.content + chunk,
                };
                mem.activeMessage = current;
                socket.sendInfo({
                  type: "stream_patch",
                  message: current,
                  isStreaming: true,
                  awaitingApproval: false,
                });
              }

              const pausedMsg: AgentMessage = {
                ...current,
                toolCall: plan.toolCall,
                status: "awaiting_approval",
              };
              mem.activeMessage = pausedMsg;
              mem.pendingPlan = plan;
              socket.sendInfo({
                type: "stream_patch",
                message: pausedMsg,
                isStreaming: false,
                awaitingApproval: true,
              });
            } catch (err) {
              if (signal.aborted || (err instanceof Error && err.name === "AbortError")) {
                return;
              }
              const failed: AgentMessage = {
                ...current,
                status: "error",
                content: err instanceof Error ? err.message : String(err),
              };
              mem.activeMessage = failed;
              socket.sendInfo({
                type: "stream_patch",
                message: failed,
                isStreaming: false,
                awaitingApproval: false,
              });
            }
          });
          return;
        }

        // Mode 2: OpenRouter (openrouter/free) streaming SSE — NO fake fallback!
        if (mode === "openrouter") {
          if (!ephemeralApiKey) {
            const errMsg = "OpenRouter API unavailable — check key or connection";
            const failedMsg: AgentMessage = {
              id: assistantId,
              role: "assistant",
              mode: "openrouter",
              content:
                "Missing OpenRouter API key. Paste your key in the BYOK input above (kept strictly in browser sessionStorage) and click Retry.",
              thinkingSteps: [
                "Aborted request: no BYOK API key supplied in browser sessionStorage.",
              ],
              status: "error",
              timestamp: nowTimeLabel(),
            };
            mem.activeMessage = failedMsg;
            socket.streamInsert<AgentMessage>("messages", failedMsg, { at: -1 });
            socket.assign({ isStreaming: false, openRouterError: errMsg });
            return;
          }

          const initialAssistant: AgentMessage = {
            id: assistantId,
            role: "assistant",
            mode: "openrouter",
            content: "",
            thinkingSteps: [
              `Connecting to ${OPENROUTER_ENDPOINT} (${OPENROUTER_MODEL}) via SSE...`,
            ],
            status: "streaming",
            timestamp: nowTimeLabel(),
          };
          mem.activeMessage = initialAssistant;
          socket.streamInsert<AgentMessage>("messages", initialAssistant, { at: -1 });
          socket.assign({ isStreaming: true, openRouterError: null });

          const systemPrompt = buildOpenRouterSystemPrompt(attachedFiles);

          socket.startAsync("agent_turn", async (signal) => {
            let current = initialAssistant;
            try {
              const response = await fetch(OPENROUTER_ENDPOINT, {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${ephemeralApiKey}`,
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
                      typeof delta.content === "string"
                        ? current.content + delta.content
                        : current.content;
                    if (nextContent !== current.content || nextThinking !== current.thinkingSteps) {
                      current = {
                        ...current,
                        content: nextContent,
                        thinkingSteps: nextThinking,
                        status: "streaming",
                      };
                      mem.activeMessage = current;
                      socket.sendInfo({
                        type: "stream_patch",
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
              socket.sendInfo({
                type: "stream_patch",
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
                content: `OpenRouter API unavailable — check key or connection (${detail})`,
                thinkingSteps: [...current.thinkingSteps, `Request failed: ${detail}`],
              };
              mem.activeMessage = failed;
              socket.sendInfo({
                type: "stream_patch",
                message: failed,
                isStreaming: false,
                awaitingApproval: false,
                openRouterError: "OpenRouter API unavailable — check key or connection",
              });
            }
          });
          return;
        }

        // Mode 3: Local WebGPU (SmolLM2-360M) via client hook pushEvent
        if (socket.context.webGpuStatus !== "ready") {
          const notReadyMsg: AgentMessage = {
            id: assistantId,
            role: "assistant",
            mode: "webgpu",
            content:
              socket.context.webGpuStatus === "unsupported"
                ? "WebGPU unavailable in this browser"
                : "Click 'Load SmolLM2-360M (WebGPU)' above to initialize the local browser model first.",
            thinkingSteps: [
              `WebGPU engine state is "${socket.context.webGpuStatus}" — no remote fallback used.`,
            ],
            status: "error",
            timestamp: nowTimeLabel(),
          };
          mem.activeMessage = notReadyMsg;
          socket.streamInsert<AgentMessage>("messages", notReadyMsg, { at: -1 });
          socket.assign({ isStreaming: false });
          return;
        }

        const webGpuDraft: AgentMessage = {
          id: assistantId,
          role: "assistant",
          mode: "webgpu",
          content: "",
          thinkingSteps: ["Dispatched prompt to local WebGPU engine (SmolLM2-360M)."],
          status: "streaming",
          timestamp: nowTimeLabel(),
        };
        mem.activeMessage = webGpuDraft;
        socket.streamInsert<AgentMessage>("messages", webGpuDraft, { at: -1 });
        socket.assign({ isStreaming: true });
        socket.pushEvent({
          type: "webgpu-generate",
          messageId: assistantId,
          prompt: promptText,
          systemPrompt: buildOpenRouterSystemPrompt(attachedFiles),
        });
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
        const nextNotices = [
          {
            id: info.id,
            actor: info.actor,
            summary: info.summary,
            mode: info.mode,
            at: info.at,
          },
          ...socket.context.activityNotices,
        ].slice(0, 4);
        socket.assign({ activityNotices: nextNotices });
      }
    },

    handleAsync(_name, outcome, socket) {
      if (!outcome.ok && socket.context.isStreaming) {
        socket.assign({ isStreaming: false });
      }
    },

    terminate(id) {
      turnStateBySocket.delete(id);
    },

    render(ctx, meta) {
      const upload = meta.uploads.context_files;
      const uploadConfigErrors = upload ? uploadErrors(upload) : [];

      return (
        <section
          id="agent-chat-studio"
          phx-hook="AgentByokHook"
          class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
          {/* Header with 3-Mode Switcher */}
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
                    aria-selected={ctx.mode === "demo" ? "true" : "false"}
                    phx-click="set-mode"
                    phx-value-mode="demo"
                    class={
                      ctx.mode === "demo"
                        ? "rounded-md border-0 bg-brand px-3 py-1 text-xs font-semibold text-white shadow-xs hover:bg-brand-dark"
                        : "rounded-md border-0 bg-transparent px-3 py-1 text-xs font-medium text-slate-300 shadow-none hover:bg-slate-800 hover:text-white"
                    }>
                    Instant Demo (0ms)
                  </button>
                  <button
                    id="mode-btn-openrouter"
                    type="button"
                    role="tab"
                    aria-selected={ctx.mode === "openrouter" ? "true" : "false"}
                    phx-click="set-mode"
                    phx-value-mode="openrouter"
                    class={
                      ctx.mode === "openrouter"
                        ? "rounded-md border-0 bg-brand px-3 py-1 text-xs font-semibold text-white shadow-xs hover:bg-brand-dark"
                        : "rounded-md border-0 bg-transparent px-3 py-1 text-xs font-medium text-slate-300 shadow-none hover:bg-slate-800 hover:text-white"
                    }>
                    OpenRouter (free)
                  </button>
                  <button
                    id="mode-btn-webgpu"
                    type="button"
                    role="tab"
                    aria-selected={ctx.mode === "webgpu" ? "true" : "false"}
                    phx-click="set-mode"
                    phx-value-mode="webgpu"
                    class={
                      ctx.mode === "webgpu"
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

          {/* Mode-Specific Configuration Strip */}
          {ctx.mode === "openrouter" ? (
            <div
              id="agent-openrouter-panel"
              class="border-b border-slate-200 bg-teal-50/50 px-5 py-3.5">
              <div class="flex flex-wrap items-end justify-between gap-3">
                <div class="min-w-[260px] flex-1" phx-update="ignore" id="openrouter-key-wrapper">
                  <label
                    for="openrouter-api-key-input"
                    class="mb-1 text-xs font-semibold text-slate-800">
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
              {ctx.openRouterError ? (
                <div
                  id="openrouter-error-banner"
                  class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  <span class="font-medium">{ctx.openRouterError}</span>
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
          ) : null}

          {ctx.mode === "webgpu" ? (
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
                        ctx.webGpuStatus === "ready"
                          ? "rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-brand-dark ring-1 ring-brand/25"
                          : ctx.webGpuStatus === "unsupported" || ctx.webGpuStatus === "error"
                          ? "rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200"
                          : "rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                      }>
                      {ctx.webGpuStatus}
                    </span>
                  </div>
                  <p id="webgpu-status-message" class="mt-1 mb-0 text-xs text-slate-600">
                    {ctx.webGpuMessage}
                  </p>
                  {ctx.webGpuStatus === "loading" ? (
                    <div class="mt-2 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-slate-200">
                      <div
                        class="h-full bg-brand transition-all duration-300"
                        style={`width: ${ctx.webGpuProgress}%`}></div>
                    </div>
                  ) : null}
                </div>
                <button
                  id="webgpu-load-btn"
                  type="button"
                  data-webgpu-load="true"
                  disabled={ctx.webGpuStatus === "loading"}
                  class="rounded-lg border border-brand bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark disabled:opacity-60">
                  {ctx.webGpuStatus === "ready"
                    ? "SmolLM2-360M Ready"
                    : ctx.webGpuStatus === "loading"
                    ? `Loading (${ctx.webGpuProgress}%)...`
                    : "Load SmolLM2-360M (WebGPU)"}
                </button>
              </div>
            </div>
          ) : null}

          {/* Multi-tab PubSub Activity Strip */}
          {ctx.activityNotices.length > 0 ? (
            <div
              id="agent-pubsub-activity"
              class="flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-slate-50/90 px-5 py-2 text-xs text-slate-600">
              <span class="inline-flex items-center gap-1.5 font-semibold text-brand-dark">
                <span class="h-1.5 w-1.5 rounded-full bg-brand"></span>
                PubSub Live Activity:
              </span>
              <span class="truncate font-mono text-[11px] text-slate-700">
                [{ctx.activityNotices[0].at}] {ctx.activityNotices[0].actor}{" "}
                {ctx.activityNotices[0].summary} ({ctx.activityNotices[0].mode})
              </span>
            </div>
          ) : null}

          {/* Streamed Conversation History */}
          <div
            id="agent-messages-scroll"
            phx-hook="AgentAutoScrollHook"
            class="max-h-[520px] min-h-[300px] overflow-y-auto bg-slate-50/60 px-5 py-5">
            <div id="agent-messages" phx-update="stream" class="flex flex-col gap-4">
              {meta.streams.messages.map(([domId, msg]: [string, AgentMessage]) => (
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
                    <div class="mb-2.5">
                      <button
                        type="button"
                        phx-click={JS.toggle({ to: `#thinking-${msg.id}` })}
                        class="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-none hover:border-brand/40 hover:bg-teal-50/40 hover:text-brand-dark">
                        <span>Thinking trace</span>
                        <span class="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                          {msg.thinkingSteps.length}
                        </span>
                      </button>
                      <div
                        id={`thinking-${msg.id}`}
                        style="display: none;"
                        class="mt-2 rounded-xl border border-slate-200/90 bg-slate-900 px-3.5 py-2.5 font-mono text-xs text-slate-200">
                        <ol class="m-0 list-decimal space-y-1 pl-4">
                          {msg.thinkingSteps.map((step) => (
                            <li class="leading-relaxed text-slate-300">{step}</li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  ) : null}

                  {/* Message Content */}
                  <div class="whitespace-pre-wrap leading-relaxed">
                    {msg.content || (msg.status === "streaming" ? "Thinking..." : "")}
                  </div>

                  {/* Simulated SQLite Tool-Call Card + HITL Approve / Deny Gate */}
                  {msg.toolCall ? (
                    <div
                      id={`tool-card-${msg.toolCall.id}`}
                      class="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100/80 px-3.5 py-2">
                        <div class="flex items-center gap-2">
                          <span class="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-brand">
                            TOOL
                          </span>
                          <span class="font-mono text-xs font-semibold text-slate-900">
                            {msg.toolCall.name}
                          </span>
                          <span class="text-xs text-slate-500">{msg.toolCall.description}</span>
                        </div>
                        <span
                          class={
                            msg.toolCall.status === "completed"
                              ? "rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-dark ring-1 ring-brand/25"
                              : msg.toolCall.status === "denied"
                              ? "rounded-full bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200"
                              : msg.toolCall.status === "running"
                              ? "rounded-full bg-sky-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200"
                              : "rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200"
                          }>
                          {msg.toolCall.status === "awaiting_approval"
                            ? "awaiting approval"
                            : msg.toolCall.status}
                        </span>
                      </div>

                      <pre class="m-0 overflow-x-auto bg-slate-950 px-3.5 py-2.5 font-mono text-xs leading-relaxed text-teal-200">
                        <code>{msg.toolCall.sql}</code>
                      </pre>

                      {msg.toolCall.status === "awaiting_approval" ? (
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

                      {msg.toolCall.result ? (
                        <div class="border-t border-slate-200 bg-white px-3.5 py-2.5">
                          <div class="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                            <span class="font-semibold text-slate-700">SQLite Query Result</span>
                            <span class="font-mono">
                              {msg.toolCall.result.rowCount} rows · {msg.toolCall.result.durationMs}
                            </span>
                          </div>
                          <div class="overflow-x-auto">
                            <table class="w-full border-collapse text-left font-mono text-xs">
                              <thead>
                                <tr class="border-b border-slate-200 text-[11px] text-slate-500">
                                  {msg.toolCall.result.columns.map((col) => (
                                    <th class="px-2 py-1 font-semibold">{col}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {msg.toolCall.result.rows.map((row) => (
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
                  ) : null}
                </article>
              ))}
            </div>
          </div>

          {/* Context Attachment Bar (<LiveFileInput>) + Composer */}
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
            {upload ? (
              <form
                id="agent-upload-form"
                phx-change="validate-upload"
                phx-submit="attach-files"
                class="mb-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3.5 py-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span class="font-semibold text-slate-700">
                      Context file (.txt/.md/.json/.csv):
                    </span>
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

                {ctx.attachedFiles.length > 0 ? (
                  <div class="mt-2 flex flex-wrap items-center gap-1.5">
                    {ctx.attachedFiles.map((file) => (
                      <span
                        id={`attached-${file.id}`}
                        class="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-teal-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-dark">
                        <span>{file.name}</span>
                        <span class="font-mono text-[10px] text-slate-500">
                          {file.charCount} chars
                        </span>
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
            ) : null}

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
        </section>
      );
    },
  });
}

export const agentChatLiveView = createAgentChatLiveView();
