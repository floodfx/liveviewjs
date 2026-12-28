import type { PresenceMeta, PresenceState } from "../presenceHelper";
import type { PeerPreset, RoomUserMeta } from "./types";

export const PRESENCE_TOPIC = "showcase:presence:arena";
export const ROOM_EVENTS_TOPIC = "showcase:presence:arena:events";
export const MAX_EMBEDDED_PEERS = 3; // Host + up to 3 embedded iframes = 4 simultaneous live views

export const PEER_PRESETS: readonly PeerPreset[] = [
  {
    name: "Ada (Host)",
    color: "#0cafba",
    ringClass: "ring-brand",
    pillClass: "bg-teal-50 text-brand-dark border-brand/30",
  },
  {
    name: "Grace (Peer 1)",
    color: "#4f46e5",
    ringClass: "ring-indigo-500",
    pillClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  {
    name: "Alan (Peer 2)",
    color: "#d97706",
    ringClass: "ring-amber-500",
    pillClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  {
    name: "Linus (Peer 3)",
    color: "#e11d48",
    ringClass: "ring-rose-500",
    pillClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
];

export const WORKSPACE_CARDS = [
  {
    id: "spec",
    title: "Architecture Spec",
    subtitle: "BroadcastChannel + Presence sync",
  },
  {
    id: "checklist",
    title: "Release Checklist",
    subtitle: "Zero-Host WASM verification",
  },
  {
    id: "perf",
    title: "Performance Budget",
    subtitle: "Sub-5ms DOM diff targets",
  },
  {
    id: "runbook",
    title: "Incident Runbook",
    subtitle: "Heartbeat TTL & reconnects",
  },
] as const;

export const POLL_OPTIONS = [
  { id: "streams", label: "O(1) LiveView Streams" },
  { id: "presence", label: "Copyable PubSub Presence" },
  { id: "wasm", label: "Zero-Host WASM Runtime" },
  { id: "js_cmds", label: "Zero-Roundtrip JS Commands" },
] as const;

export const REACTION_EMOJIS = ["🚀", "🔥", "👏", "⚡", "🎉", "💚"] as const;

export function makeInitials(name: string): string {
  const parts = name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "LV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function nowTimeLabel(): string {
  return new Date().toISOString().slice(11, 19);
}

export function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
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

export function flattenPresences(state: PresenceState<RoomUserMeta>): PresenceMeta<RoomUserMeta>[] {
  const users: PresenceMeta<RoomUserMeta>[] = [];
  for (const entry of Object.values(state)) {
    if (entry.metas.length > 0) {
      users.push(entry.metas[entry.metas.length - 1]);
    }
  }
  users.sort((a, b) => a.online_at - b.online_at);
  return users;
}

export function buildInitialPeerIdentity(
  rawPeer: string | null,
  socketId: string,
  connected: boolean
): {
  userId: string;
  peerLabel: string;
  displayName: string;
  initialMeta: RoomUserMeta;
} {
  const peerIndex = rawPeer ? Number.parseInt(rawPeer, 10) : 0;
  const presetIdx =
    Number.isFinite(peerIndex) && peerIndex >= 0 ? peerIndex % PEER_PRESETS.length : 0;
  const preset = PEER_PRESETS[presetIdx];
  const peerLabel = rawPeer ? `Peer ${rawPeer}` : "Host";
  // Static-WASM tabs/iframes share the same pre-rendered socket.id, so generate a
  // unique per-connection userId on connected mount to prevent presence key collisions.
  const userId = connected
    ? `${rawPeer ? `peer-${rawPeer}` : "host"}-${Math.random().toString(36).slice(2, 8)}`
    : `user-${socketId.slice(-6)}`;

  const initialMeta: RoomUserMeta = {
    userId,
    name: preset.name,
    initials: makeInitials(preset.name),
    color: preset.color,
    ringClass: preset.ringClass,
    pillClass: preset.pillClass,
    typing: false,
    activeCard: WORKSPACE_CARDS[presetIdx % WORKSPACE_CARDS.length].id,
    vote: null,
    peerTag: peerLabel,
  };

  return { userId, peerLabel, displayName: preset.name, initialMeta };
}

export function computePollTallies(onlineUsers: PresenceMeta<RoomUserMeta>[]): {
  voteCounts: Map<string, number>;
  totalVotes: number;
} {
  const voteCounts = new Map<string, number>();
  let totalVotes = 0;
  for (const user of onlineUsers) {
    if (user.vote) {
      voteCounts.set(user.vote, (voteCounts.get(user.vote) ?? 0) + 1);
      totalVotes += 1;
    }
  }
  return { voteCounts, totalVotes };
}
