import type { PresenceInfo, PresenceState } from "../presenceHelper";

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

export interface PeerPreset {
  name: string;
  color: string;
  ringClass: string;
  pillClass: string;
}
