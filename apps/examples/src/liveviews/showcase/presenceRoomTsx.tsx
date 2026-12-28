import { createLiveView, SingleProcessPubSub, type PubSub } from "liveviewjs";
import {
  createPresenceHelper,
  type PresenceInfo,
  type PresenceMeta,
  type PresenceState,
} from "./presenceHelper";

export interface RoomUserMeta extends Record<string, unknown> {
  userId: string;
  name: string;
  initials: string;
  color: string;
  ringClass: string;
  pillClass: string;
  typing: boolean;
  activeCard: string;
  vote: string | null;
  peerTag: string;
}

export interface RoomNote {
  id: string;
  actor: string;
  color: string;
  text: string;
  at: string;
}

export type PresenceRoomContext = {
  userId: string;
  displayName: string;
  nameDraft: string;
  noteDraft: string;
  isEmbed: boolean;
  peerLabel: string;
  currentPath: string;
  embeddedPeers: number[];
  presences: PresenceState<RoomUserMeta>;
  notes: RoomNote[];
  diffCount: number;
  reactionCount: number;
  ttlSeconds: number;
};

export type PresenceRoomEvents =
  | { type: "add-peer" }
  | { type: "remove-peer"; peer: string }
  | { type: "clear-peers" }
  | { type: "rename"; name?: string }
  | { type: "name-change"; name?: string }
  | { type: "typing"; note?: string }
  | { type: "stop-typing" }
  | { type: "send-note"; note?: string }
  | { type: "focus-card"; card: string }
  | { type: "vote"; option: string }
  | { type: "clear-vote" }
  | { type: "react"; emoji: string };

export type PresenceRoomInfos =
  | PresenceInfo<RoomUserMeta>
  | {
      type: "room_reaction";
      id: string;
      emoji: string;
      actor: string;
      color: string;
    }
  | {
      type: "room_note";
      id: string;
      actor: string;
      color: string;
      text: string;
      at: string;
    };

const PRESENCE_TOPIC = "showcase:presence:arena";
const ROOM_EVENTS_TOPIC = "showcase:presence:arena:events";
const MAX_EMBEDDED_PEERS = 3; // Host + up to 3 embedded iframes = 4 simultaneous live views

const defaultPresencePubSub = new SingleProcessPubSub({ isolated: true });

interface PeerPreset {
  name: string;
  color: string;
  ringClass: string;
  pillClass: string;
}

const PEER_PRESETS: readonly PeerPreset[] = [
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

const WORKSPACE_CARDS = [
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

const POLL_OPTIONS = [
  { id: "streams", label: "O(1) LiveView Streams" },
  { id: "presence", label: "Copyable PubSub Presence" },
  { id: "wasm", label: "Zero-Host WASM Runtime" },
  { id: "js_cmds", label: "Zero-Roundtrip JS Commands" },
] as const;

const REACTION_EMOJIS = ["🚀", "🔥", "👏", "⚡", "🎉", "💚"] as const;

function makeInitials(name: string): string {
  const parts = name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "LV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function nowTimeLabel(): string {
  return new Date().toISOString().slice(11, 19);
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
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

function flattenPresences(state: PresenceState<RoomUserMeta>): PresenceMeta<RoomUserMeta>[] {
  const users: PresenceMeta<RoomUserMeta>[] = [];
  for (const entry of Object.values(state)) {
    if (entry.metas.length > 0) {
      users.push(entry.metas[entry.metas.length - 1]);
    }
  }
  users.sort((a, b) => a.online_at - b.online_at);
  return users;
}

export function createPresenceRoomLiveView(pubSub: PubSub = defaultPresencePubSub) {
  const presence = createPresenceHelper<RoomUserMeta>(pubSub, { ttlMs: 35_000 });

  return createLiveView<PresenceRoomContext, PresenceRoomEvents, PresenceRoomInfos>({
    async mount(socket) {
      socket.pageTitle("Multiplayer Presence Arena");

      const isEmbed = socket.url.searchParams.get("embed") === "1";
      const rawPeer = socket.url.searchParams.get("peer");
      const peerIndex = rawPeer ? Number.parseInt(rawPeer, 10) : 0;
      const presetIdx =
        Number.isFinite(peerIndex) && peerIndex >= 0 ? peerIndex % PEER_PRESETS.length : 0;
      const preset = PEER_PRESETS[presetIdx];
      const peerLabel = rawPeer ? `Peer ${rawPeer}` : "Host";
      // Static-WASM tabs/iframes share the same pre-rendered socket.id, so generate a
      // unique per-connection userId on connected mount to prevent presence key collisions.
      const userId = socket.connected
        ? `${rawPeer ? `peer-${rawPeer}` : "host"}-${Math.random().toString(36).slice(2, 8)}`
        : `user-${socket.id.slice(-6)}`;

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

      socket.assign({
        userId,
        displayName: preset.name,
        nameDraft: preset.name,
        noteDraft: "",
        isEmbed,
        peerLabel,
        currentPath: socket.url.pathname || "/showcase/presence-room",
        embeddedPeers: [],
        presences: presence.list(PRESENCE_TOPIC),
        notes: [],
        diffCount: 0,
        reactionCount: 0,
        ttlSeconds: Math.round(presence.ttlMs / 1000),
      });

      if (socket.connected) {
        await socket.subscribe(ROOM_EVENTS_TOPIC);
        await presence.subscribe(socket, PRESENCE_TOPIC);
        await presence.track(socket, PRESENCE_TOPIC, userId, initialMeta);
        presence.startHeartbeat(socket, PRESENCE_TOPIC, 10_000);
        socket.assign({ presences: presence.list(PRESENCE_TOPIC) });
      }
    },

    handleParams(url, socket) {
      socket.assign({
        currentPath: url.pathname || socket.context.currentPath,
        isEmbed: url.searchParams.get("embed") === "1",
      });
    },

    async handleEvent(event, socket) {
      const userId = socket.context.userId;

      if (event.type === "add-peer") {
        const current = socket.context.embeddedPeers;
        if (current.length >= MAX_EMBEDDED_PEERS) return;
        let nextPeer = 1;
        while (current.includes(nextPeer)) {
          nextPeer += 1;
        }
        socket.assign({ embeddedPeers: [...current, nextPeer] });
        return;
      }

      if (event.type === "remove-peer") {
        const peerNum = Number.parseInt(event.peer, 10);
        if (Number.isFinite(peerNum)) {
          socket.assign({
            embeddedPeers: socket.context.embeddedPeers.filter((p) => p !== peerNum),
          });
        }
        return;
      }

      if (event.type === "clear-peers") {
        socket.assign({ embeddedPeers: [] });
        return;
      }

      if (event.type === "name-change") {
        socket.assign({ nameDraft: event.name ?? "" });
        return;
      }

      if (event.type === "rename") {
        const nextName = (event.name ?? socket.context.nameDraft).trim().slice(0, 28);
        if (!nextName) return;
        socket.assign({ displayName: nextName, nameDraft: nextName });
        await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
          ...prev,
          name: nextName,
          initials: makeInitials(nextName),
        }));
        return;
      }

      if (event.type === "focus-card") {
        await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
          ...prev,
          activeCard: event.card,
        }));
        return;
      }

      if (event.type === "vote") {
        await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
          ...prev,
          vote: prev.vote === event.option ? null : event.option,
        }));
        return;
      }

      if (event.type === "clear-vote") {
        await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
          ...prev,
          vote: null,
        }));
        return;
      }

      if (event.type === "typing") {
        const draft = event.note ?? "";
        const isTypingNow = draft.trim().length > 0;
        socket.assign({ noteDraft: draft });
        await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
          ...prev,
          typing: isTypingNow,
        }));

        if (isTypingNow) {
          socket.startAsync(
            "typing_idle",
            async (signal) => {
              await abortableDelay(2400, signal);
              return true;
            },
            async (outcome, s) => {
              if (outcome.ok) {
                await presence.update(s, PRESENCE_TOPIC, s.context.userId, (prev) => ({
                  ...prev,
                  typing: false,
                }));
              }
            }
          );
        } else {
          socket.cancelAsync("typing_idle");
        }
        return;
      }

      if (event.type === "stop-typing") {
        socket.cancelAsync("typing_idle");
        await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
          ...prev,
          typing: false,
        }));
        return;
      }

      if (event.type === "send-note") {
        const text = (event.note ?? socket.context.noteDraft).trim().slice(0, 160);
        if (!text) return;
        socket.cancelAsync("typing_idle");
        socket.assign({ noteDraft: "" });
        const selfMeta = presence.list(PRESENCE_TOPIC)[userId]?.metas[0];
        await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
          ...prev,
          typing: false,
        }));
        await pubSub.broadcast<PresenceRoomInfos>(ROOM_EVENTS_TOPIC, {
          type: "room_note",
          id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          actor: socket.context.displayName,
          color: selfMeta?.color ?? "#0cafba",
          text,
          at: nowTimeLabel(),
        });
        return;
      }

      if (event.type === "react") {
        const selfMeta = presence.list(PRESENCE_TOPIC)[userId]?.metas[0];
        await pubSub.broadcast<PresenceRoomInfos>(ROOM_EVENTS_TOPIC, {
          type: "room_reaction",
          id: `rx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          emoji: event.emoji,
          actor: socket.context.displayName,
          color: selfMeta?.color ?? "#0cafba",
        });
      }
    },

    handleInfo(info, socket) {
      if (info.type === "presence_state") {
        socket.assign({ presences: presence.list(PRESENCE_TOPIC) });
      } else if (info.type === "presence_diff") {
        socket.assign({
          presences: presence.list(PRESENCE_TOPIC),
          diffCount: socket.context.diffCount + 1,
        });
      } else if (info.type === "room_reaction") {
        socket.assign({ reactionCount: socket.context.reactionCount + 1 });
        socket.pushEvent({
          type: "presence-reaction",
          emoji: info.emoji,
          actor: info.actor,
          color: info.color,
        });
      } else if (info.type === "room_note") {
        const nextNotes = [
          {
            id: info.id,
            actor: info.actor,
            color: info.color,
            text: info.text,
            at: info.at,
          },
          ...socket.context.notes,
        ].slice(0, 6);
        socket.assign({ notes: nextNotes });
      }
    },

    async terminate(id) {
      await presence.terminate(id);
    },

    render(ctx) {
      const onlineUsers = flattenPresences(ctx.presences);
      const selfMeta = onlineUsers.find((u) => u.userId === ctx.userId);
      const typingUsers = onlineUsers.filter((u) => u.typing);

      // Compute collaborative poll tallies from active online presences
      const voteCounts = new Map<string, number>();
      let totalVotes = 0;
      for (const user of onlineUsers) {
        if (user.vote) {
          voteCounts.set(user.vote, (voteCounts.get(user.vote) ?? 0) + 1);
          totalVotes += 1;
        }
      }

      const totalClientViews = 1 + ctx.embeddedPeers.length;
      const canAddPeer = ctx.embeddedPeers.length < MAX_EMBEDDED_PEERS;

      return (
        <div id="presence-arena-root" class="space-y-4">
          {/* Main Presence Arena Card */}
          <section class="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
            {/* Floating Emoji Reaction Stage (phx-update="ignore") */}
            <div
              id="presence-reaction-stage"
              phx-hook="PresenceReactionHook"
              phx-update="ignore"
              aria-hidden="true"
              class="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-44 overflow-hidden"></div>

            {/* Header */}
            <header class="border-b border-slate-200 bg-slate-950 px-5 py-3.5 text-white">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="inline-flex h-2.5 w-2.5 rounded-full bg-brand"></span>
                    <h1
                      class={
                        ctx.isEmbed
                          ? "mb-0 font-display text-base font-bold tracking-tight text-white"
                          : "mb-0 font-display text-lg font-bold tracking-tight text-white"
                      }>
                      Multiplayer Presence Arena
                    </h1>
                    <span class="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-brand">
                      {ctx.peerLabel}
                    </span>
                  </div>
                  {!ctx.isEmbed ? (
                    <p class="mt-0.5 mb-0 text-xs text-slate-300">
                      Copyable app-local <code class="text-brand">presenceHelper.ts</code> over{" "}
                      <code class="text-brand">BroadcastChannelPubSub</code> /{" "}
                      <code class="text-brand">SingleProcessPubSub</code>
                    </p>
                  ) : null}
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  <span
                    id="presence-online-count"
                    class="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/15 px-2.5 py-1 font-mono text-xs font-semibold text-teal-200">
                    <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-brand"></span>
                    {onlineUsers.length} online
                  </span>

                  {!ctx.isEmbed ? (
                    <div class="flex items-center gap-1.5">
                      <button
                        id="add-client-view-btn"
                        type="button"
                        phx-click="add-peer"
                        disabled={!canAddPeer}
                        class="rounded-lg border border-brand bg-brand px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:border-brand-dark hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50">
                        {canAddPeer
                          ? `+ Add Client View (${totalClientViews}/4)`
                          : "4 Client Views Active"}
                      </button>
                      {ctx.embeddedPeers.length > 0 ? (
                        <button
                          id="close-all-peers-btn"
                          type="button"
                          phx-click="clear-peers"
                          class="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 shadow-none hover:border-slate-500 hover:bg-slate-800 hover:text-white">
                          Close Panes
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </header>

            <div class={ctx.isEmbed ? "space-y-4 p-4" : "space-y-5 p-5"}>
              {/* Online Avatars + Identity Bar */}
              <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2.5">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-xs font-semibold text-slate-600">Online:</span>
                  <div id="presence-avatar-list" class="flex flex-wrap items-center gap-1.5">
                    {onlineUsers.map((user) => (
                      <span
                        id={`presence-pill-${user.userId}`}
                        class={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${user.pillClass}`}>
                        <span
                          class="inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white"
                          style={`background-color: ${user.color};`}>
                          {user.initials}
                        </span>
                        <span>{user.name}</span>
                        {user.userId === ctx.userId ? (
                          <span class="font-mono text-[10px] opacity-70">(you)</span>
                        ) : null}
                        {user.typing ? (
                          <span class="font-mono text-[10px] font-semibold">···</span>
                        ) : null}
                      </span>
                    ))}
                  </div>
                </div>

                <form
                  phx-change="name-change"
                  phx-submit="rename"
                  class="flex items-center gap-1.5">
                  <input
                    type="text"
                    name="name"
                    value={ctx.nameDraft}
                    aria-label="Your display name"
                    placeholder="Display name"
                    class="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                  />
                  <button
                    type="submit"
                    class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-none hover:border-brand hover:text-brand-dark">
                    Rename
                  </button>
                </form>
              </div>

              {/* Active-Card Focus Ring Buttons */}
              <div>
                <div class="mb-2 flex items-center justify-between">
                  <h2 class="mb-0 font-display text-sm font-semibold text-slate-900">
                    Active Workspace Focus
                  </h2>
                  <span class="text-[11px] text-slate-500">
                    Click a card to broadcast your live focus ring
                  </span>
                </div>
                <div
                  class={
                    ctx.isEmbed
                      ? "grid grid-cols-2 gap-2.5"
                      : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
                  }>
                  {WORKSPACE_CARDS.map((card) => {
                    const focusedPeers = onlineUsers.filter((u) => u.activeCard === card.id);
                    const isSelfFocused = selfMeta?.activeCard === card.id;
                    const primaryFocus = focusedPeers[0];
                    const ringClasses = isSelfFocused
                      ? "border-brand ring-2 ring-brand/40 bg-teal-50/40"
                      : primaryFocus
                      ? `border-slate-300 ring-2 ${primaryFocus.ringClass}/40 bg-white`
                      : "border-slate-200 bg-white hover:border-slate-300";

                    return (
                      <button
                        id={`focus-card-${card.id}`}
                        type="button"
                        phx-click="focus-card"
                        phx-value-card={card.id}
                        class={`flex flex-col items-start justify-between rounded-xl border p-3 text-left shadow-xs transition ${ringClasses}`}>
                        <div class="w-full">
                          <div class="flex items-center justify-between gap-1">
                            <span class="font-display text-xs font-bold text-slate-900">
                              {card.title}
                            </span>
                            {isSelfFocused ? (
                              <span class="rounded bg-brand/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-dark">
                                focused
                              </span>
                            ) : null}
                          </div>
                          <p class="mt-0.5 mb-2 text-[11px] font-normal text-slate-500">
                            {card.subtitle}
                          </p>
                        </div>

                        <div class="flex min-h-[22px] flex-wrap items-center gap-1">
                          {focusedPeers.length > 0 ? (
                            focusedPeers.map((peer) => (
                              <span
                                title={peer.name}
                                class="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white"
                                style={`background-color: ${peer.color};`}>
                                {peer.initials}
                              </span>
                            ))
                          ) : (
                            <span class="text-[10px] text-slate-400">No viewers</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Collaborative Poll (Live SVG Percentage Bars) + Typing/Reactions */}
              <div
                class={
                  ctx.isEmbed ? "grid grid-cols-1 gap-4" : "grid grid-cols-1 gap-5 lg:grid-cols-2"
                }>
                {/* Poll with Live SVG Percentage Bars */}
                <div class="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <div class="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <h2 class="mb-0 font-display text-sm font-semibold text-slate-900">
                        Live Collaborative Poll
                      </h2>
                      <p class="m-0 text-[11px] text-slate-500">
                        Favorite LiveViewJS superpower · {totalVotes} active{" "}
                        {totalVotes === 1 ? "vote" : "votes"}
                      </p>
                    </div>
                    {selfMeta?.vote ? (
                      <button
                        type="button"
                        phx-click="clear-vote"
                        class="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 shadow-none hover:border-slate-300">
                        Clear vote
                      </button>
                    ) : null}
                  </div>

                  <div id="presence-poll-options" class="space-y-2">
                    {POLL_OPTIONS.map((opt) => {
                      const count = voteCounts.get(opt.id) ?? 0;
                      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                      const isVoted = selfMeta?.vote === opt.id;

                      return (
                        <button
                          id={`poll-opt-${opt.id}`}
                          type="button"
                          phx-click="vote"
                          phx-value-option={opt.id}
                          class={
                            isVoted
                              ? "flex w-full flex-col gap-1.5 rounded-lg border border-brand bg-teal-50/70 px-3 py-2 text-left shadow-none"
                              : "flex w-full flex-col gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left shadow-none hover:border-brand/50"
                          }>
                          <div class="flex w-full items-center justify-between gap-2 text-xs">
                            <span class="font-medium text-slate-900">{opt.label}</span>
                            <span class="font-mono text-[11px] font-semibold text-brand-dark">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <svg
                            viewBox="0 0 100 6"
                            preserveAspectRatio="none"
                            aria-label={`${opt.label}: ${pct}%`}
                            class="h-2 w-full overflow-hidden rounded-full">
                            <rect x="0" y="0" width="100" height="6" rx="3" fill="#e2e8f0" />
                            <rect
                              x="0"
                              y="0"
                              width={pct}
                              height="6"
                              rx="3"
                              fill={isVoted ? "#09909a" : "#0cafba"}
                            />
                          </svg>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Typing Indicator + Live Notes + Emoji Reaction Bursts */}
                <div class="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <div class="space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <h2 class="mb-0 font-display text-sm font-semibold text-slate-900">
                        Live Typing &amp; Reactions
                      </h2>
                      <span class="font-mono text-[11px] text-slate-500">
                        diffs: {ctx.diffCount} · ttl: {ctx.ttlSeconds}s
                      </span>
                    </div>

                    {/* Floating Emoji Reaction Buttons */}
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="text-[11px] font-medium text-slate-500">Burst:</span>
                      {REACTION_EMOJIS.map((emoji) => (
                        <button
                          type="button"
                          phx-click="react"
                          phx-value-emoji={emoji}
                          aria-label={`Send ${emoji} reaction`}
                          class="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-sm shadow-xs transition hover:-translate-y-0.5 hover:border-brand hover:bg-teal-50/60">
                          {emoji}
                        </button>
                      ))}
                    </div>

                    {/* Typing Indicator Status */}
                    <div
                      id="presence-typing-indicator"
                      class="min-h-[24px] rounded-lg border border-slate-200/80 bg-white px-3 py-1.5 text-xs">
                      {typingUsers.length > 0 ? (
                        <span class="inline-flex items-center gap-1.5 font-medium text-brand-dark">
                          <span class="inline-block h-1.5 w-1.5 animate-ping rounded-full bg-brand"></span>
                          {typingUsers.map((u) => u.name).join(", ")}{" "}
                          {typingUsers.length === 1 ? "is" : "are"} typing...
                        </span>
                      ) : (
                        <span class="text-slate-400">
                          Start typing below to broadcast a debounced typing indicator...
                        </span>
                      )}
                    </div>

                    {/* Debounced Typing + Live Room Note Composer */}
                    <form
                      phx-change="typing"
                      phx-submit="send-note"
                      class="flex items-center gap-2">
                      <input
                        id={`presence-note-input-${ctx.userId}`}
                        type="text"
                        name="note"
                        value={ctx.noteDraft}
                        phx-debounce="250"
                        phx-blur="stop-typing"
                        placeholder="Type to trigger live indicator or press Enter to post..."
                        class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                      />
                      <button
                        type="submit"
                        class="rounded-lg border border-brand bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark">
                        Post
                      </button>
                    </form>
                  </div>

                  {/* Recent Live Room Notes */}
                  {ctx.notes.length > 0 ? (
                    <ul
                      id="presence-notes-feed"
                      class="m-0 flex max-h-28 list-none flex-col gap-1.5 overflow-y-auto p-0">
                      {ctx.notes.map((note) => (
                        <li class="flex items-baseline justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-700">
                          <span class="min-w-0 break-words">
                            <strong style={`color: ${note.color};`}>{note.actor}:</strong>{" "}
                            {note.text}
                          </span>
                          <span class="shrink-0 font-mono text-[10px] text-slate-400">
                            {note.at}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          {/* Side-by-Side Embedded Peer Iframe Panes (Host View Only) */}
          {!ctx.isEmbed && ctx.embeddedPeers.length > 0 ? (
            <section id="presence-peer-panes" class="space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 class="mb-0 font-display text-base font-semibold text-slate-900">
                    Side-by-Side Live Client Views ({ctx.embeddedPeers.length} embedded{" "}
                    {ctx.embeddedPeers.length === 1 ? "pane" : "panes"})
                  </h2>
                  <p class="m-0 text-xs text-slate-500">
                    Each pane runs an independent LiveView client synced live via{" "}
                    <code class="text-brand-dark">BroadcastChannelPubSub</code> +{" "}
                    <code class="text-brand-dark">presenceHelper.ts</code>.
                  </p>
                </div>
              </div>

              <div
                class={
                  ctx.embeddedPeers.length === 1
                    ? "grid grid-cols-1 gap-4"
                    : "grid grid-cols-1 gap-4 lg:grid-cols-2"
                }>
                {ctx.embeddedPeers.map((peerNum) => {
                  const iframeSrc = `${ctx.currentPath}?embed=1&peer=${peerNum}`;
                  return (
                    <div
                      id={`peer-pane-${peerNum}`}
                      class="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-sm">
                      <div class="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3.5 py-2">
                        <div class="flex items-center gap-2">
                          <span class="h-2 w-2 rounded-full bg-brand"></span>
                          <span class="font-display text-xs font-semibold text-slate-800">
                            Embedded Client — Peer {peerNum}
                          </span>
                          <code class="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                            ?embed=1&amp;peer={peerNum}
                          </code>
                        </div>
                        <button
                          type="button"
                          phx-click="remove-peer"
                          phx-value-peer={String(peerNum)}
                          class="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 shadow-none hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700">
                          × Disconnect
                        </button>
                      </div>
                      <div id={`peer-frame-wrap-${peerNum}`} phx-update="ignore">
                        <iframe
                          id={`peer-iframe-${peerNum}`}
                          title={`Multiplayer Presence Arena Peer ${peerNum}`}
                          src={iframeSrc}
                          class="h-[540px] w-full border-0 bg-slate-50"></iframe>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
      );
    },
  });
}

export const presenceRoomLiveView = createPresenceRoomLiveView();
