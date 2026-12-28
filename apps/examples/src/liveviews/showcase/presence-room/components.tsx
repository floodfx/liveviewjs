import type { PresenceMeta } from "../presenceHelper";
import { POLL_OPTIONS, REACTION_EMOJIS, WORKSPACE_CARDS } from "./constants";
import type { PresenceRoomContext, RoomNote, RoomUserMeta } from "./types";

export function PresenceHeader({
  isEmbed,
  peerLabel,
  onlineUsers,
  canAddPeer,
  embeddedPeerCount,
}: {
  isEmbed: boolean;
  peerLabel: string;
  onlineUsers: PresenceMeta<RoomUserMeta>[];
  canAddPeer: boolean;
  embeddedPeerCount: number;
}) {
  return (
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-5 py-3">
      <div class="flex items-center gap-2">
        <span class="inline-block h-2 w-2 rounded-full bg-brand"></span>
        <h1 class="mb-0 font-display text-sm font-semibold tracking-tight text-slate-900">
          Presence
        </h1>
        {isEmbed ? (
          <span class="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
            {peerLabel}
          </span>
        ) : null}
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <div class="flex items-center gap-2">
          {onlineUsers.length > 0 ? (
            <div class="flex items-center -space-x-1.5">
              {onlineUsers.slice(0, 6).map((user) => (
                <span
                  title={user.name}
                  class="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white ring-2 ring-white"
                  style={`background-color: ${user.color};`}>
                  {user.initials}
                </span>
              ))}
            </div>
          ) : null}
          <span
            id="presence-online-count"
            class="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-dark ring-1 ring-brand/25">
            <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-brand"></span>
            {onlineUsers.length} online
          </span>
        </div>

        {!isEmbed ? (
          <div class="flex items-center gap-1.5">
            <button
              id="add-client-view-btn"
              type="button"
              phx-click="add-peer"
              disabled={!canAddPeer}
              class="rounded-lg border border-brand bg-brand px-2.5 py-1 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50">
              {canAddPeer ? "+ Add Client View" : "4/4 Views"}
            </button>
            {embeddedPeerCount > 0 ? (
              <button
                id="close-all-peers-btn"
                type="button"
                phx-click="clear-peers"
                class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-none hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900">
                Close Panes
              </button>
            ) : null}
          </div>
        ) : null}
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
    <div class="flex flex-wrap items-center justify-between gap-2.5">
      <div id="presence-avatar-list" class="flex flex-wrap items-center gap-1.5">
        {onlineUsers.map((user) => (
          <span
            id={`presence-pill-${user.userId}`}
            class={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${user.pillClass}`}>
            <span
              class="inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white"
              style={`background-color: ${user.color};`}>
              {user.initials}
            </span>
            <span>{user.name}</span>
            {user.userId === currentUserId ? (
              <span class="font-mono text-[10px] opacity-65">(you)</span>
            ) : null}
            {user.typing ? <span class="font-mono text-[10px] font-semibold">···</span> : null}
          </span>
        ))}
      </div>

      <form phx-change="name-change" phx-submit="rename" class="flex items-center gap-1.5">
        <input
          type="text"
          name="name"
          value={nameDraft}
          aria-label="Your display name"
          placeholder="Name"
          class="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
        <button
          type="submit"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-none hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900">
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
          ? "border-brand ring-2 ring-brand/35 bg-teal-50/35"
          : primaryFocus
          ? `border-slate-300 ring-2 ${primaryFocus.ringClass}/35 bg-white`
          : "border-slate-200 bg-white hover:border-slate-300";

        return (
          <button
            id={`focus-card-${card.id}`}
            type="button"
            phx-click="focus-card"
            phx-value-card={card.id}
            class={`flex min-h-[78px] flex-col items-start justify-between rounded-xl border p-3.5 text-left shadow-2xs transition ${ringClasses}`}>
            <span class="font-display text-xs font-semibold text-slate-900">{card.title}</span>

            <div class="mt-3 flex min-h-[22px] flex-wrap items-center gap-1">
              {focusedPeers.map((peer) => (
                <span
                  title={peer.name}
                  class="inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-white ring-2 ring-white"
                  style={`background-color: ${peer.color};`}>
                  {peer.initials}
                </span>
              ))}
            </div>
          </button>
        );
      })}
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
    <div class="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h2 class="mb-0 font-display text-xs font-semibold text-slate-900">
          What should we ship next?
        </h2>
        <div class="flex items-center gap-2">
          <span class="font-mono text-[11px] text-slate-500">
            {totalVotes} {totalVotes === 1 ? "vote" : "votes"}
          </span>
          {selfVote ? (
            <button
              type="button"
              phx-click="clear-vote"
              class="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 shadow-none hover:border-slate-300 hover:text-slate-900">
              Clear
            </button>
          ) : null}
        </div>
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
                  ? "flex w-full flex-col gap-1.5 rounded-lg border border-brand bg-teal-50/60 px-3 py-2 text-left shadow-none"
                  : "flex w-full flex-col gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3 py-2 text-left shadow-none hover:border-slate-300"
              }>
              <div class="flex w-full items-center justify-between gap-2 text-xs">
                <span class="font-medium text-slate-800">{opt.label}</span>
                <span class="font-mono text-[11px] font-semibold text-slate-600">{count}</span>
              </div>
              <svg
                viewBox="0 0 100 5"
                preserveAspectRatio="none"
                aria-label={`${opt.label}: ${pct}%`}
                class="h-1.5 w-full overflow-hidden rounded-full">
                <rect x="0" y="0" width="100" height="5" rx="2.5" fill="#e2e8f0" />
                <rect
                  x="0"
                  y="0"
                  width={pct}
                  height="5"
                  rx="2.5"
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
  typingUsers,
  notes,
}: {
  userId: string;
  noteDraft: string;
  typingUsers: PresenceMeta<RoomUserMeta>[];
  notes: RoomNote[];
}) {
  return (
    <div class="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
      <div class="space-y-3">
        <div class="flex flex-wrap items-center gap-1.5">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              type="button"
              phx-click="react"
              phx-value-emoji={emoji}
              aria-label={`Send ${emoji} reaction`}
              class="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-sm shadow-2xs transition hover:-translate-y-0.5 hover:border-brand hover:bg-teal-50/50">
              {emoji}
            </button>
          ))}
        </div>

        <form phx-change="typing" phx-submit="send-note" class="flex items-center gap-2">
          <input
            id={`presence-note-input-${userId}`}
            type="text"
            name="note"
            value={noteDraft}
            phx-debounce="250"
            phx-blur="stop-typing"
            placeholder="Write a note..."
            class="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          <button
            type="submit"
            class="rounded-lg border border-brand bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark">
            Post
          </button>
        </form>

        <div id="presence-typing-indicator" class="min-h-[18px] text-xs">
          {typingUsers.length > 0 ? (
            <span class="inline-flex items-center gap-1.5 font-medium text-brand-dark">
              <span class="inline-block h-1.5 w-1.5 animate-ping rounded-full bg-brand"></span>
              {typingUsers.map((u) => u.name).join(", ")} typing...
            </span>
          ) : null}
        </div>
      </div>

      {notes.length > 0 ? (
        <ul
          id="presence-notes-feed"
          class="m-0 flex max-h-32 list-none flex-col gap-1.5 overflow-y-auto p-0">
          {notes.map((note) => (
            <li class="flex items-baseline justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-700">
              <span class="min-w-0 break-words">
                <strong style={`color: ${note.color};`}>{note.actor}</strong> {note.text}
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
    <section id="presence-peer-panes">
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
              class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
              <div class="flex items-center justify-between border-b border-slate-200/80 bg-slate-50 px-3.5 py-2">
                <div class="flex items-center gap-2">
                  <span class="h-1.5 w-1.5 rounded-full bg-brand"></span>
                  <span class="font-display text-xs font-semibold text-slate-800">
                    Peer {peerNum}
                  </span>
                </div>
                <button
                  type="button"
                  phx-click="remove-peer"
                  phx-value-peer={String(peerNum)}
                  aria-label={`Close Peer ${peerNum}`}
                  class="inline-flex h-6 w-6 items-center justify-center rounded-md border-0 bg-transparent p-0 text-sm text-slate-400 shadow-none hover:bg-slate-200/70 hover:text-slate-700">
                  ×
                </button>
              </div>
              <div id={`peer-frame-wrap-${peerNum}`} phx-update="ignore">
                <iframe
                  id={`peer-iframe-${peerNum}`}
                  title={`Peer ${peerNum}`}
                  src={iframeSrc}
                  class="h-[520px] w-full border-0 bg-slate-50"></iframe>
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
        onlineUsers={onlineUsers}
        canAddPeer={ctx.embeddedPeers.length < maxEmbeddedPeers}
        embeddedPeerCount={ctx.embeddedPeers.length}
      />

      <div class={ctx.isEmbed ? "space-y-4 p-4" : "space-y-4 p-5"}>
        <OnlineRosterBar
          onlineUsers={onlineUsers}
          currentUserId={ctx.userId}
          nameDraft={ctx.nameDraft}
        />
        <WorkspaceFocusGrid isEmbed={ctx.isEmbed} onlineUsers={onlineUsers} selfMeta={selfMeta} />
        <div
          class={ctx.isEmbed ? "grid grid-cols-1 gap-4" : "grid grid-cols-1 gap-4 lg:grid-cols-2"}>
          <CollaborativePollPanel
            voteCounts={voteCounts}
            totalVotes={totalVotes}
            selfVote={selfMeta?.vote}
          />
          <TypingAndReactionsPanel
            userId={ctx.userId}
            noteDraft={ctx.noteDraft}
            typingUsers={typingUsers}
            notes={ctx.notes}
          />
        </div>
      </div>
    </section>
  );
}
