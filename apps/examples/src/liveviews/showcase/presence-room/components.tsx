import type { PresenceMeta } from "../presenceHelper";
import { POLL_OPTIONS, REACTION_EMOJIS, WORKSPACE_CARDS } from "./constants";
import type { PresenceRoomContext, RoomNote, RoomUserMeta } from "./types";

export function PresenceHeader({
  isEmbed,
  peerLabel,
  onlineCount,
  canAddPeer,
  totalClientViews,
  embeddedPeerCount,
}: {
  isEmbed: boolean;
  peerLabel: string;
  onlineCount: number;
  canAddPeer: boolean;
  totalClientViews: number;
  embeddedPeerCount: number;
}) {
  return (
    <header class="border-b border-slate-200 bg-slate-950 px-5 py-3.5 text-white">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <span class="inline-flex h-2.5 w-2.5 rounded-full bg-brand"></span>
            <h1
              class={
                isEmbed
                  ? "mb-0 font-display text-base font-bold tracking-tight text-white"
                  : "mb-0 font-display text-lg font-bold tracking-tight text-white"
              }>
              Multiplayer Presence Arena
            </h1>
            <span class="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-brand">
              {peerLabel}
            </span>
          </div>
          {!isEmbed ? (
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
            {onlineCount} online
          </span>

          {!isEmbed ? (
            <div class="flex items-center gap-1.5">
              <button
                id="add-client-view-btn"
                type="button"
                phx-click="add-peer"
                disabled={!canAddPeer}
                class="rounded-lg border border-brand bg-brand px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:border-brand-dark hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50">
                {canAddPeer ? `+ Add Client View (${totalClientViews}/4)` : "4 Client Views Active"}
              </button>
              {embeddedPeerCount > 0 ? (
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
  );
}

export function OnlineRosterBar({
  onlineUsers,
  currentUserId,
  nameDraft,
}: {
  onlineUsers: PresenceMeta<RoomUserMeta>[];
  currentUserId: string;
  nameDraft: string;
}) {
  return (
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
              {user.userId === currentUserId ? (
                <span class="font-mono text-[10px] opacity-70">(you)</span>
              ) : null}
              {user.typing ? <span class="font-mono text-[10px] font-semibold">···</span> : null}
            </span>
          ))}
        </div>
      </div>

      <form phx-change="name-change" phx-submit="rename" class="flex items-center gap-1.5">
        <input
          type="text"
          name="name"
          value={nameDraft}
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
  );
}

export function WorkspaceFocusGrid({
  isEmbed,
  onlineUsers,
  selfMeta,
}: {
  isEmbed: boolean;
  onlineUsers: PresenceMeta<RoomUserMeta>[];
  selfMeta: PresenceMeta<RoomUserMeta> | undefined;
}) {
  return (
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
          isEmbed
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
                  <span class="font-display text-xs font-bold text-slate-900">{card.title}</span>
                  {isSelfFocused ? (
                    <span class="rounded bg-brand/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-dark">
                      focused
                    </span>
                  ) : null}
                </div>
                <p class="mt-0.5 mb-2 text-[11px] font-normal text-slate-500">{card.subtitle}</p>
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
  );
}

export function CollaborativePollPanel({
  voteCounts,
  totalVotes,
  selfVote,
}: {
  voteCounts: Map<string, number>;
  totalVotes: number;
  selfVote: string | null | undefined;
}) {
  return (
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
        {selfVote ? (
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
          const isVoted = selfVote === opt.id;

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
  );
}

export function TypingAndReactionsPanel({
  userId,
  noteDraft,
  diffCount,
  ttlSeconds,
  typingUsers,
  notes,
}: {
  userId: string;
  noteDraft: string;
  diffCount: number;
  ttlSeconds: number;
  typingUsers: PresenceMeta<RoomUserMeta>[];
  notes: RoomNote[];
}) {
  return (
    <div class="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div class="space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <h2 class="mb-0 font-display text-sm font-semibold text-slate-900">
            Live Typing &amp; Reactions
          </h2>
          <span class="font-mono text-[11px] text-slate-500">
            diffs: {diffCount} · ttl: {ttlSeconds}s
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
              {typingUsers.map((u) => u.name).join(", ")} {typingUsers.length === 1 ? "is" : "are"}{" "}
              typing...
            </span>
          ) : (
            <span class="text-slate-400">
              Start typing below to broadcast a debounced typing indicator...
            </span>
          )}
        </div>

        {/* Debounced Typing + Live Room Note Composer */}
        <form phx-change="typing" phx-submit="send-note" class="flex items-center gap-2">
          <input
            id={`presence-note-input-${userId}`}
            type="text"
            name="note"
            value={noteDraft}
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
      {notes.length > 0 ? (
        <ul
          id="presence-notes-feed"
          class="m-0 flex max-h-28 list-none flex-col gap-1.5 overflow-y-auto p-0">
          {notes.map((note) => (
            <li class="flex items-baseline justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-700">
              <span class="min-w-0 break-words">
                <strong style={`color: ${note.color};`}>{note.actor}:</strong> {note.text}
              </span>
              <span class="shrink-0 font-mono text-[10px] text-slate-400">{note.at}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function EmbeddedPeerPanes({
  embeddedPeers,
  currentPath,
}: {
  embeddedPeers: number[];
  currentPath: string;
}) {
  return (
    <section id="presence-peer-panes" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="mb-0 font-display text-base font-semibold text-slate-900">
            Side-by-Side Live Client Views ({embeddedPeers.length} embedded{" "}
            {embeddedPeers.length === 1 ? "pane" : "panes"})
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
          embeddedPeers.length === 1
            ? "grid grid-cols-1 gap-4"
            : "grid grid-cols-1 gap-4 lg:grid-cols-2"
        }>
        {embeddedPeers.map((peerNum) => {
          const iframeSrc = `${currentPath}?embed=1&peer=${peerNum}`;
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
  );
}

export function PresenceArenaCard({
  ctx,
  onlineUsers,
  selfMeta,
  typingUsers,
  voteCounts,
  totalVotes,
  maxEmbeddedPeers,
}: {
  ctx: PresenceRoomContext;
  onlineUsers: PresenceMeta<RoomUserMeta>[];
  selfMeta: PresenceMeta<RoomUserMeta> | undefined;
  typingUsers: PresenceMeta<RoomUserMeta>[];
  voteCounts: Map<string, number>;
  totalVotes: number;
  maxEmbeddedPeers: number;
}) {
  return (
    <section class="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      <div
        id="presence-reaction-stage"
        phx-hook="PresenceReactionHook"
        phx-update="ignore"
        aria-hidden="true"
        class="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-44 overflow-hidden"></div>

      <PresenceHeader
        isEmbed={ctx.isEmbed}
        peerLabel={ctx.peerLabel}
        onlineCount={onlineUsers.length}
        canAddPeer={ctx.embeddedPeers.length < maxEmbeddedPeers}
        totalClientViews={1 + ctx.embeddedPeers.length}
        embeddedPeerCount={ctx.embeddedPeers.length}
      />

      <div class={ctx.isEmbed ? "space-y-4 p-4" : "space-y-5 p-5"}>
        <OnlineRosterBar
          onlineUsers={onlineUsers}
          currentUserId={ctx.userId}
          nameDraft={ctx.nameDraft}
        />
        <WorkspaceFocusGrid isEmbed={ctx.isEmbed} onlineUsers={onlineUsers} selfMeta={selfMeta} />
        <div
          class={ctx.isEmbed ? "grid grid-cols-1 gap-4" : "grid grid-cols-1 gap-5 lg:grid-cols-2"}>
          <CollaborativePollPanel
            voteCounts={voteCounts}
            totalVotes={totalVotes}
            selfVote={selfMeta?.vote}
          />
          <TypingAndReactionsPanel
            userId={ctx.userId}
            noteDraft={ctx.noteDraft}
            diffCount={ctx.diffCount}
            ttlSeconds={ctx.ttlSeconds}
            typingUsers={typingUsers}
            notes={ctx.notes}
          />
        </div>
      </div>
    </section>
  );
}
