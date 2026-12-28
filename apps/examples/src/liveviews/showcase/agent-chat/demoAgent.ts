import type {
  ActiveTurnMemory,
  AgentChatContext,
  AgentMessage,
  AgentMode,
  AgentToolCall,
  AttachedContextFile,
  PendingApprovalPlan,
  SimulatedQueryResult,
  StreamPatchEmitter,
  WebGpuStatus,
} from "./types";

export const QUICK_PROMPTS = [
  "Analyze Q4 revenue anomalies by region",
  "Audit slowest SQLite queries and indexes",
  "Summarize attached context & recommend next steps",
] as const;

export function nowTimeLabel(): string {
  const d = new Date();
  return d.toISOString().slice(11, 19);
}

export function makeShortId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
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

export function splitIntoStreamChunks(text: string, wordsPerChunk: number = 3): string[] {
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

export function createWelcomeMessage(): AgentMessage {
  return {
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
}

export function createResetMessage(id: string, mode: AgentMode): AgentMessage {
  return {
    id,
    role: "assistant",
    mode,
    content: "Conversation stream reset. Send a prompt to begin a fresh agent turn.",
    thinkingSteps: ["Stream reset with `{ reset: true }` — DOM pruned cleanly."],
    status: "complete",
    timestamp: nowTimeLabel(),
  };
}

export function createUserMessage(id: string, mode: AgentMode, content: string): AgentMessage {
  return {
    id,
    role: "user",
    mode,
    content,
    thinkingSteps: [],
    status: "complete",
    timestamp: nowTimeLabel(),
  };
}

export function createDemoInitialMessage(id: string, firstThinkingStep: string): AgentMessage {
  return {
    id,
    role: "assistant",
    mode: "demo",
    content: "",
    thinkingSteps: [firstThinkingStep],
    status: "streaming",
    timestamp: nowTimeLabel(),
  };
}

export function createStoppedMessage(activeMessage: AgentMessage): AgentMessage {
  return {
    ...activeMessage,
    status: "stopped",
    content:
      activeMessage.content.trim().length > 0
        ? activeMessage.content
        : "Generation cancelled before tokens arrived.",
  };
}

export function createWebGpuNotReadyMessage(id: string, webGpuStatus: WebGpuStatus): AgentMessage {
  return {
    id,
    role: "assistant",
    mode: "webgpu",
    content:
      webGpuStatus === "unsupported"
        ? "WebGPU unavailable in this browser"
        : "Click 'Load SmolLM2-360M (WebGPU)' above to initialize the local browser model first.",
    thinkingSteps: [`WebGPU engine state is "${webGpuStatus}" — no remote fallback used.`],
    status: "error",
    timestamp: nowTimeLabel(),
  };
}

export function createWebGpuDraftMessage(id: string): AgentMessage {
  return {
    id,
    role: "assistant",
    mode: "webgpu",
    content: "",
    thinkingSteps: ["Dispatched prompt to local WebGPU engine (SmolLM2-360M)."],
    status: "streaming",
    timestamp: nowTimeLabel(),
  };
}

export function buildDeterministicPlan(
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

export async function runDemoPhase1(params: {
  initialMessage: AgentMessage;
  phase1Thinking: string[];
  phase1Tokens: string[];
  plan: PendingApprovalPlan;
  mem: ActiveTurnMemory;
  signal: AbortSignal;
  emitPatch: StreamPatchEmitter;
}): Promise<void> {
  const { initialMessage, phase1Thinking, phase1Tokens, plan, mem, signal, emitPatch } = params;
  let current = initialMessage;
  try {
    for (let i = 1; i < phase1Thinking.length; i += 1) {
      await abortableSleep(90, signal);
      current = {
        ...current,
        thinkingSteps: [...current.thinkingSteps, phase1Thinking[i]],
      };
      mem.activeMessage = current;
      emitPatch({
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
      emitPatch({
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
    emitPatch({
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
    emitPatch({
      message: failed,
      isStreaming: false,
      awaitingApproval: false,
    });
  }
}

export async function runDemoToolResolution(params: {
  streamingMessage: AgentMessage;
  plan: PendingApprovalPlan;
  approved: boolean;
  mem: ActiveTurnMemory;
  signal: AbortSignal;
  emitPatch: StreamPatchEmitter;
}): Promise<void> {
  const { streamingMessage, plan, approved, mem, signal, emitPatch } = params;
  let current = streamingMessage;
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
      emitPatch({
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
      emitPatch({
        message: current,
        isStreaming: true,
        awaitingApproval: false,
      });
    }

    const completed: AgentMessage = { ...current, status: "complete" };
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
    const failed: AgentMessage = {
      ...current,
      status: "error",
      content: `${current.content}\n\n[Error: ${err instanceof Error ? err.message : String(err)}]`,
    };
    mem.activeMessage = failed;
    emitPatch({
      message: failed,
      isStreaming: false,
      awaitingApproval: false,
    });
  }
}

export function prepareDemoTurn(
  assistantId: string,
  promptText: string,
  attachedFiles: AttachedContextFile[],
  mem: ActiveTurnMemory,
  emitPatch: StreamPatchEmitter
): { initialMessage: AgentMessage; run: (signal: AbortSignal) => Promise<void> } {
  const { phase1Thinking, phase1Tokens, plan } = buildDeterministicPlan(
    assistantId,
    promptText,
    attachedFiles
  );
  const initialMessage = createDemoInitialMessage(assistantId, phase1Thinking[0]);
  return {
    initialMessage,
    run: (signal) =>
      runDemoPhase1({
        initialMessage,
        phase1Thinking,
        phase1Tokens,
        plan,
        mem,
        signal,
        emitPatch,
      }),
  };
}

export function createInitialAgentContext(socketId: string): AgentChatContext {
  return {
    mode: "demo",
    actorLabel: `Session-${socketId.slice(-4).toUpperCase()}`,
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
  };
}

export function prepareToolResolutionTurn(
  activeMsg: AgentMessage,
  plan: PendingApprovalPlan,
  approved: boolean,
  mem: ActiveTurnMemory,
  emitPatch: StreamPatchEmitter
): { streamingMessage: AgentMessage; run: (signal: AbortSignal) => Promise<void> } {
  const streamingMessage: AgentMessage = {
    ...activeMsg,
    toolCall: { ...plan.toolCall, status: approved ? "running" : "denied" },
    status: "streaming",
  };
  return {
    streamingMessage,
    run: (signal) =>
      runDemoToolResolution({ streamingMessage, plan, approved, mem, signal, emitPatch }),
  };
}
