import { createLiveView, SingleProcessPubSub, type PubSub } from "liveviewjs";
import { createPresenceHelper } from "../presenceHelper";
import { EmbeddedPeerPanes, PresenceArenaCard } from "./components";
import {
  abortableDelay,
  buildInitialPeerIdentity,
  computePollTallies,
  flattenPresences,
  makeInitials,
  MAX_EMBEDDED_PEERS,
  nowTimeLabel,
  PRESENCE_TOPIC,
  ROOM_EVENTS_TOPIC,
} from "./constants";
import type {
  PresenceRoomContext,
  PresenceRoomEvents,
  PresenceRoomInfos,
  RoomUserMeta,
} from "./types";

export type {
  PresenceRoomContext,
  PresenceRoomEvents,
  PresenceRoomInfos,
  RoomNote,
  RoomUserMeta,
} from "./types";

const defaultPresencePubSub = new SingleProcessPubSub({ isolated: true });

export function createPresenceRoomLiveView(pubSub: PubSub = defaultPresencePubSub) {
  const presence = createPresenceHelper<RoomUserMeta>(pubSub, { ttlMs: 35_000 });

  return createLiveView<PresenceRoomContext, PresenceRoomEvents, PresenceRoomInfos>({
    async mount(socket) {
      socket.pageTitle("Multiplayer Presence Arena");

      const isEmbed = socket.url.searchParams.get("embed") === "1";
      const rawPeer = socket.url.searchParams.get("peer");
      const { userId, peerLabel, displayName, initialMeta } = buildInitialPeerIdentity(
        rawPeer,
        socket.id,
        socket.connected
      );

      socket.assign({
        userId,
        displayName,
        nameDraft: displayName,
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

      switch (event.type) {
        case "add-peer": {
          const current = socket.context.embeddedPeers;
          if (current.length >= MAX_EMBEDDED_PEERS) return;
          let nextPeer = 1;
          while (current.includes(nextPeer)) nextPeer += 1;
          socket.assign({ embeddedPeers: [...current, nextPeer] });
          return;
        }

        case "remove-peer": {
          const peerNum = Number.parseInt(event.peer, 10);
          if (Number.isFinite(peerNum)) {
            socket.assign({
              embeddedPeers: socket.context.embeddedPeers.filter((p) => p !== peerNum),
            });
          }
          return;
        }

        case "clear-peers":
          socket.assign({ embeddedPeers: [] });
          return;

        case "name-change":
          socket.assign({ nameDraft: event.name ?? "" });
          return;

        case "rename": {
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

        case "focus-card":
          await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
            ...prev,
            activeCard: event.card,
          }));
          return;

        case "vote":
          await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
            ...prev,
            vote: prev.vote === event.option ? null : event.option,
          }));
          return;

        case "clear-vote":
          await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
            ...prev,
            vote: null,
          }));
          return;

        case "typing": {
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

        case "stop-typing":
          socket.cancelAsync("typing_idle");
          await presence.update(socket, PRESENCE_TOPIC, userId, (prev) => ({
            ...prev,
            typing: false,
          }));
          return;

        case "send-note": {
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

        case "react": {
          const selfMeta = presence.list(PRESENCE_TOPIC)[userId]?.metas[0];
          await pubSub.broadcast<PresenceRoomInfos>(ROOM_EVENTS_TOPIC, {
            type: "room_reaction",
            id: `rx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            emoji: event.emoji,
            actor: socket.context.displayName,
            color: selfMeta?.color ?? "#0cafba",
          });
          return;
        }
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
        socket.assign({
          notes: [
            {
              id: info.id,
              actor: info.actor,
              color: info.color,
              text: info.text,
              at: info.at,
            },
            ...socket.context.notes,
          ].slice(0, 6),
        });
      }
    },

    async terminate(id) {
      await presence.terminate(id);
    },

    render(ctx) {
      const onlineUsers = flattenPresences(ctx.presences);
      const selfMeta = onlineUsers.find((u) => u.userId === ctx.userId);
      const typingUsers = onlineUsers.filter((u) => u.typing);
      const { voteCounts, totalVotes } = computePollTallies(onlineUsers);

      return (
        <div id="presence-arena-root" class="space-y-4">
          <PresenceArenaCard
            ctx={ctx}
            onlineUsers={onlineUsers}
            selfMeta={selfMeta}
            typingUsers={typingUsers}
            voteCounts={voteCounts}
            totalVotes={totalVotes}
            maxEmbeddedPeers={MAX_EMBEDDED_PEERS}
          />
          {!ctx.isEmbed && ctx.embeddedPeers.length > 0 ? (
            <EmbeddedPeerPanes embeddedPeers={ctx.embeddedPeers} currentPath={ctx.currentPath} />
          ) : null}
        </div>
      );
    },
  });
}

export const presenceRoomLiveView = createPresenceRoomLiveView();
