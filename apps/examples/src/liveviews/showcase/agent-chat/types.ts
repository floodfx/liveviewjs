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

export interface ActiveTurnMemory {
  activeMessage?: AgentMessage;
  pendingPlan?: PendingApprovalPlan;
  nextMsgSeq: number;
}

export type StreamPatchEmitter = (patch: {
  message: AgentMessage;
  isStreaming: boolean;
  awaitingApproval: boolean;
  openRouterError?: string | null;
}) => void;
