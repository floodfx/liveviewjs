/**
 * Copyable App-Local Presence Helper for LiveViewJS
 * =================================================
 *
 * This file is intentionally NOT exported from `liveviewjs` core.
 * Instead, it is a self-contained, zero-dependency (~260 lines) pattern you can
 * copy directly into any LiveViewJS application and customize for your domain.
 *
 * How it works:
 * - Built directly on top of any LiveViewJS `PubSub` implementation
 *   (`SingleProcessPubSub` in Node/Bun/Deno, `BroadcastChannelPubSub` in Zero-Host
 *   WASM / multi-iframe / multi-tab browsers, or `createDistributedPubSub` with Redis).
 * - Maintains a per-topic presence map (`{ [key]: { metas: [...] } }`) with unique
 *   `phx_ref` tags matching Phoenix Presence semantics.
 * - Replicates joins, updates, leaves, heartbeats, and initial state snapshots over
 *   a dedicated internal PubSub sync channel so separate JS realms (Web Workers,
 *   iframes, browser tabs, or distributed nodes) stay in lockstep.
 * - Tracks per-socket registrations so calling `presence.terminate(socketId)` inside
 *   your LiveView's `terminate(id)` hook cleanly untracks every topic and stops any
 *   associated heartbeat timers.
 *
 * Typical usage inside a LiveView:
 * ```ts
 * const presence = createPresenceHelper<MyMeta>(pubSub, { ttlMs: 30_000 });
 *
 * mount(socket) {
 *   if (socket.connected) {
 *     await presence.subscribe(socket, "room:lobby");
 *     await presence.track(socket, "room:lobby", userId, { name: "Ada" });
 *   }
 * }
 * handleInfo(info, socket) {
 *   if (info.type === "presence_state" || info.type === "presence_diff") {
 *     socket.assign({ presences: presence.list("room:lobby") });
 *   }
 * }
 * terminate(id) {
 *   await presence.terminate(id);
 * }
 * ```
 */

import type { AnyLiveContext, LiveInfo, LiveViewSocket, PubSub } from "liveviewjs";

export type PresenceMeta<TMeta extends Record<string, unknown> = Record<string, unknown>> =
  TMeta & {
    phx_ref: string;
    online_at: number;
    updated_at: number;
  };

export interface PresenceEntry<TMeta extends Record<string, unknown> = Record<string, unknown>> {
  metas: PresenceMeta<TMeta>[];
}

export type PresenceState<TMeta extends Record<string, unknown> = Record<string, unknown>> = Record<
  string,
  PresenceEntry<TMeta>
>;

export interface PresenceDiff<TMeta extends Record<string, unknown> = Record<string, unknown>> {
  joins: PresenceState<TMeta>;
  leaves: PresenceState<TMeta>;
}

export type PresenceStateInfo<TMeta extends Record<string, unknown> = Record<string, unknown>> = {
  type: "presence_state";
  topic: string;
  state: PresenceState<TMeta>;
};

export type PresenceDiffInfo<TMeta extends Record<string, unknown> = Record<string, unknown>> = {
  type: "presence_diff";
  topic: string;
  joins: PresenceState<TMeta>;
  leaves: PresenceState<TMeta>;
};

export type PresenceInfo<TMeta extends Record<string, unknown> = Record<string, unknown>> =
  | PresenceStateInfo<TMeta>
  | PresenceDiffInfo<TMeta>;

export interface PresenceHelperOptions {
  /**
   * Time-to-live in milliseconds before an unrefreshed presence entry is considered expired.
   * Defaults to 35_000 ms (35 seconds).
   */
  ttlMs?: number;
  /**
   * Optional topic prefix for internal PubSub replication messages.
   * Defaults to `"presence:__sync__:"`.
   */
  syncTopicPrefix?: string;
}

type StoredEntry<TMeta extends Record<string, unknown>> = {
  meta: PresenceMeta<TMeta>;
  ownerId: string;
  socketId?: string;
};

type LocalRegistration = {
  topic: string;
  key: string;
  phxRef: string;
};

type PresenceSyncEnvelope<TMeta extends Record<string, unknown>> =
  | {
      type: "upsert";
      senderId: string;
      topic: string;
      key: string;
      meta: PresenceMeta<TMeta>;
    }
  | {
      type: "update";
      senderId: string;
      topic: string;
      key: string;
      prevRef: string;
      meta: PresenceMeta<TMeta>;
    }
  | {
      type: "leave";
      senderId: string;
      topic: string;
      key: string;
      phxRef: string;
    }
  | {
      type: "heartbeat";
      senderId: string;
      topic: string;
      refs: Array<{ key: string; phxRef: string; updatedAt: number }>;
    }
  | {
      type: "sync_req";
      senderId: string;
      topic: string;
    }
  | {
      type: "sync_res";
      senderId: string;
      topic: string;
      entries: Array<{ key: string; meta: PresenceMeta<TMeta> }>;
    };

type AnyPresenceSocket = LiveViewSocket<AnyLiveContext, LiveInfo>;

export interface PresenceHelper<TMeta extends Record<string, unknown> = Record<string, unknown>> {
  readonly ttlMs: number;
  subscribe(socket: AnyPresenceSocket, topic: string): Promise<PresenceState<TMeta>>;
  unsubscribe(socket: AnyPresenceSocket, topic: string): Promise<void>;
  track(
    socket: AnyPresenceSocket,
    topic: string,
    key: string,
    meta: TMeta
  ): Promise<PresenceMeta<TMeta> | undefined>;
  update(
    socket: AnyPresenceSocket,
    topic: string,
    key: string,
    updater: Partial<TMeta> | ((current: Readonly<PresenceMeta<TMeta>>) => TMeta)
  ): Promise<PresenceMeta<TMeta> | undefined>;
  untrack(socket: AnyPresenceSocket, topic: string, key: string): Promise<void>;
  list(topic: string): PresenceState<TMeta>;
  heartbeat(socket: AnyPresenceSocket, topic?: string): Promise<void>;
  pruneExpired(topic?: string, now?: number): number;
  startHeartbeat(socket: AnyPresenceSocket, topic: string, intervalMs?: number): () => void;
  terminate(socketId: string): Promise<void>;
}

let helperCounter = 0;

function makeId(prefix: string): string {
  helperCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${helperCounter}_${rand}`;
}

function cloneMeta<TMeta extends Record<string, unknown>>(
  meta: PresenceMeta<TMeta>
): PresenceMeta<TMeta> {
  return { ...meta };
}

function addEntryToDiff<TMeta extends Record<string, unknown>>(
  target: PresenceState<TMeta>,
  key: string,
  meta: PresenceMeta<TMeta>
): void {
  if (!target[key]) {
    target[key] = { metas: [] };
  }
  target[key].metas.push(cloneMeta(meta));
}

function isEmptyState<TMeta extends Record<string, unknown>>(state: PresenceState<TMeta>): boolean {
  return Object.keys(state).length === 0;
}

/**
 * Creates a copyable app-local Presence manager backed by any LiveViewJS `PubSub`.
 */
export function createPresenceHelper<
  TMeta extends Record<string, unknown> = Record<string, unknown>
>(pubSub: PubSub, options: PresenceHelperOptions = {}): PresenceHelper<TMeta> {
  const instanceId = makeId("pres");
  const ttlMs = options.ttlMs ?? 35_000;
  const syncTopicPrefix = options.syncTopicPrefix ?? "presence:__sync__:";

  // topic -> key -> phx_ref -> StoredEntry
  const topicEntries = new Map<string, Map<string, Map<string, StoredEntry<TMeta>>>>();
  // topic -> socketId -> socket
  const localSubscribers = new Map<string, Map<string, AnyPresenceSocket>>();
  // topic -> PubSub subscriber id on internal sync channel
  const syncSubIds = new Map<string, string>();
  // socketId -> tracked registrations
  const socketRegistrations = new Map<string, LocalRegistration[]>();
  // socketId -> active cleanup disposers (heartbeats, sweepers)
  const socketDisposers = new Map<string, Set<() => void>>();

  const syncTopicFor = (topic: string) => `${syncTopicPrefix}${topic}`;

  function getOrCreateTopicMap(topic: string): Map<string, Map<string, StoredEntry<TMeta>>> {
    let keys = topicEntries.get(topic);
    if (!keys) {
      keys = new Map();
      topicEntries.set(topic, keys);
    }
    return keys;
  }

  function deliverDiff(
    topic: string,
    joins: PresenceState<TMeta>,
    leaves: PresenceState<TMeta>
  ): void {
    if (isEmptyState(joins) && isEmptyState(leaves)) {
      return;
    }
    const subs = localSubscribers.get(topic);
    if (!subs || subs.size === 0) {
      return;
    }
    const payload: PresenceDiffInfo<TMeta> = {
      type: "presence_diff",
      topic,
      joins,
      leaves,
    };
    for (const sock of subs.values()) {
      try {
        sock.sendInfo(payload);
      } catch {
        // Ignore sockets already tearing down
      }
    }
  }

  function upsertInternal(
    topic: string,
    key: string,
    entry: StoredEntry<TMeta>
  ): PresenceMeta<TMeta> | undefined {
    const keys = getOrCreateTopicMap(topic);
    let refs = keys.get(key);
    if (!refs) {
      refs = new Map();
      keys.set(key, refs);
    }
    const existing = refs.get(entry.meta.phx_ref);
    refs.set(entry.meta.phx_ref, entry);
    return existing?.meta;
  }

  function removeInternal(
    topic: string,
    key: string,
    phxRef: string
  ): PresenceMeta<TMeta> | undefined {
    const keys = topicEntries.get(topic);
    const refs = keys?.get(key);
    if (!refs) {
      return undefined;
    }
    const removed = refs.get(phxRef);
    if (!removed) {
      return undefined;
    }
    refs.delete(phxRef);
    if (refs.size === 0) {
      keys?.delete(key);
    }
    if (keys && keys.size === 0) {
      topicEntries.delete(topic);
    }
    return removed.meta;
  }

  function collectOwnedEntries(topic: string): Array<{ key: string; meta: PresenceMeta<TMeta> }> {
    const keys = topicEntries.get(topic);
    if (!keys) {
      return [];
    }
    const out: Array<{ key: string; meta: PresenceMeta<TMeta> }> = [];
    const now = Date.now();
    for (const [key, refs] of keys.entries()) {
      for (const entry of refs.values()) {
        if (entry.ownerId === instanceId && now - entry.meta.updated_at <= ttlMs) {
          out.push({ key, meta: cloneMeta(entry.meta) });
        }
      }
    }
    return out;
  }

  async function ensureSyncChannel(topic: string): Promise<void> {
    if (syncSubIds.has(topic)) {
      return;
    }
    const syncTopic = syncTopicFor(topic);
    const subId = await pubSub.subscribe<PresenceSyncEnvelope<TMeta>>(syncTopic, (envelope) => {
      if (!envelope || typeof envelope !== "object" || envelope.senderId === instanceId) {
        return;
      }
      if (envelope.topic !== topic) {
        return;
      }

      if (envelope.type === "upsert") {
        const prev = upsertInternal(topic, envelope.key, {
          meta: cloneMeta(envelope.meta),
          ownerId: envelope.senderId,
        });
        const joins: PresenceState<TMeta> = {};
        const leaves: PresenceState<TMeta> = {};
        addEntryToDiff(joins, envelope.key, envelope.meta);
        if (prev) {
          addEntryToDiff(leaves, envelope.key, prev);
        }
        deliverDiff(topic, joins, leaves);
      } else if (envelope.type === "update") {
        const removed = removeInternal(topic, envelope.key, envelope.prevRef);
        upsertInternal(topic, envelope.key, {
          meta: cloneMeta(envelope.meta),
          ownerId: envelope.senderId,
        });
        const joins: PresenceState<TMeta> = {};
        const leaves: PresenceState<TMeta> = {};
        addEntryToDiff(joins, envelope.key, envelope.meta);
        if (removed) {
          addEntryToDiff(leaves, envelope.key, removed);
        }
        deliverDiff(topic, joins, leaves);
      } else if (envelope.type === "leave") {
        const removed = removeInternal(topic, envelope.key, envelope.phxRef);
        if (removed) {
          const leaves: PresenceState<TMeta> = {};
          addEntryToDiff(leaves, envelope.key, removed);
          deliverDiff(topic, {}, leaves);
        }
      } else if (envelope.type === "heartbeat") {
        const keys = topicEntries.get(topic);
        if (!keys) return;
        for (const item of envelope.refs) {
          const entry = keys.get(item.key)?.get(item.phxRef);
          if (entry) {
            entry.meta = { ...entry.meta, updated_at: item.updatedAt };
          }
        }
      } else if (envelope.type === "sync_req") {
        const owned = collectOwnedEntries(topic);
        if (owned.length > 0) {
          void pubSub.broadcast<PresenceSyncEnvelope<TMeta>>(syncTopic, {
            type: "sync_res",
            senderId: instanceId,
            topic,
            entries: owned,
          });
        }
      } else if (envelope.type === "sync_res") {
        const joins: PresenceState<TMeta> = {};
        const now = Date.now();
        for (const item of envelope.entries) {
          if (now - item.meta.updated_at > ttlMs) continue;
          const prev = upsertInternal(topic, item.key, {
            meta: cloneMeta(item.meta),
            ownerId: envelope.senderId,
          });
          if (!prev) {
            addEntryToDiff(joins, item.key, item.meta);
          }
        }
        deliverDiff(topic, joins, {});
      }
    });
    syncSubIds.set(topic, subId);
  }

  function list(topic: string): PresenceState<TMeta> {
    const keys = topicEntries.get(topic);
    if (!keys) {
      return {};
    }
    const now = Date.now();
    const state: PresenceState<TMeta> = {};
    for (const [key, refs] of keys.entries()) {
      const activeMetas: PresenceMeta<TMeta>[] = [];
      for (const entry of refs.values()) {
        if (now - entry.meta.updated_at <= ttlMs) {
          activeMetas.push(cloneMeta(entry.meta));
        }
      }
      if (activeMetas.length > 0) {
        activeMetas.sort((a, b) => a.online_at - b.online_at);
        state[key] = { metas: activeMetas };
      }
    }
    return state;
  }

  function pruneExpired(topic?: string, now: number = Date.now()): number {
    const topicsToCheck = topic ? [topic] : [...topicEntries.keys()];
    let totalPruned = 0;

    for (const currentTopic of topicsToCheck) {
      const keys = topicEntries.get(currentTopic);
      if (!keys) continue;
      const leaves: PresenceState<TMeta> = {};
      for (const [key, refs] of [...keys.entries()]) {
        for (const [phxRef, entry] of [...refs.entries()]) {
          if (now - entry.meta.updated_at > ttlMs) {
            refs.delete(phxRef);
            addEntryToDiff(leaves, key, entry.meta);
            totalPruned += 1;
          }
        }
        if (refs.size === 0) {
          keys.delete(key);
        }
      }
      if (keys.size === 0) {
        topicEntries.delete(currentTopic);
      }
      deliverDiff(currentTopic, {}, leaves);
    }

    return totalPruned;
  }

  async function subscribe(
    socket: AnyPresenceSocket,
    topic: string
  ): Promise<PresenceState<TMeta>> {
    const snapshot = list(topic);
    if (!socket.connected) {
      return snapshot;
    }

    await ensureSyncChannel(topic);

    let subs = localSubscribers.get(topic);
    if (!subs) {
      subs = new Map();
      localSubscribers.set(topic, subs);
    }
    subs.set(socket.id, socket);

    const stateInfo: PresenceStateInfo<TMeta> = {
      type: "presence_state",
      topic,
      state: snapshot,
    };
    socket.sendInfo(stateInfo);

    // Ask any peer workers / tabs / nodes for their currently tracked presences
    await pubSub.broadcast<PresenceSyncEnvelope<TMeta>>(syncTopicFor(topic), {
      type: "sync_req",
      senderId: instanceId,
      topic,
    });

    return snapshot;
  }

  async function unsubscribe(socket: AnyPresenceSocket, topic: string): Promise<void> {
    const subs = localSubscribers.get(topic);
    if (!subs) return;
    subs.delete(socket.id);
    if (subs.size === 0) {
      localSubscribers.delete(topic);
      const subId = syncSubIds.get(topic);
      if (subId) {
        syncSubIds.delete(topic);
        await pubSub.unsubscribe(syncTopicFor(topic), subId);
      }
    }
  }

  async function track(
    socket: AnyPresenceSocket,
    topic: string,
    key: string,
    meta: TMeta
  ): Promise<PresenceMeta<TMeta> | undefined> {
    if (!socket.connected) {
      return undefined;
    }
    await ensureSyncChannel(topic);

    const existingRegs = socketRegistrations.get(socket.id) ?? [];
    const duplicate = existingRegs.find((r) => r.topic === topic && r.key === key);
    if (duplicate) {
      return await update(socket, topic, key, () => meta);
    }

    const now = Date.now();
    const phxRef = makeId("ref");
    const fullMeta: PresenceMeta<TMeta> = {
      ...meta,
      phx_ref: phxRef,
      online_at: now,
      updated_at: now,
    };

    upsertInternal(topic, key, {
      meta: fullMeta,
      ownerId: instanceId,
      socketId: socket.id,
    });

    existingRegs.push({ topic, key, phxRef });
    socketRegistrations.set(socket.id, existingRegs);

    const joins: PresenceState<TMeta> = {};
    addEntryToDiff(joins, key, fullMeta);
    deliverDiff(topic, joins, {});

    await pubSub.broadcast<PresenceSyncEnvelope<TMeta>>(syncTopicFor(topic), {
      type: "upsert",
      senderId: instanceId,
      topic,
      key,
      meta: fullMeta,
    });

    return cloneMeta(fullMeta);
  }

  async function update(
    socket: AnyPresenceSocket,
    topic: string,
    key: string,
    updater: Partial<TMeta> | ((current: Readonly<PresenceMeta<TMeta>>) => TMeta)
  ): Promise<PresenceMeta<TMeta> | undefined> {
    if (!socket.connected) {
      return undefined;
    }
    const regs = socketRegistrations.get(socket.id);
    const reg = regs?.find((r) => r.topic === topic && r.key === key);
    if (!reg) {
      const initialMeta =
        typeof updater === "function"
          ? updater({
              phx_ref: "",
              online_at: Date.now(),
              updated_at: Date.now(),
            } as PresenceMeta<TMeta>)
          : (updater as TMeta);
      return await track(socket, topic, key, initialMeta);
    }

    const keys = topicEntries.get(topic);
    const prevEntry = keys?.get(key)?.get(reg.phxRef);
    if (!prevEntry) {
      return undefined;
    }

    const prevMeta = prevEntry.meta;
    const prevRef = reg.phxRef;
    const nextUserMeta: TMeta =
      typeof updater === "function"
        ? updater(cloneMeta(prevMeta))
        : ({ ...prevMeta, ...updater } as TMeta);

    const nextRef = makeId("ref");
    const nextMeta: PresenceMeta<TMeta> = {
      ...nextUserMeta,
      phx_ref: nextRef,
      online_at: prevMeta.online_at,
      updated_at: Date.now(),
    };

    removeInternal(topic, key, prevRef);
    upsertInternal(topic, key, {
      meta: nextMeta,
      ownerId: instanceId,
      socketId: socket.id,
    });
    reg.phxRef = nextRef;

    const joins: PresenceState<TMeta> = {};
    const leaves: PresenceState<TMeta> = {};
    addEntryToDiff(joins, key, nextMeta);
    addEntryToDiff(leaves, key, prevMeta);
    deliverDiff(topic, joins, leaves);

    await pubSub.broadcast<PresenceSyncEnvelope<TMeta>>(syncTopicFor(topic), {
      type: "update",
      senderId: instanceId,
      topic,
      key,
      prevRef,
      meta: nextMeta,
    });

    return cloneMeta(nextMeta);
  }

  async function untrack(socket: AnyPresenceSocket, topic: string, key: string): Promise<void> {
    const regs = socketRegistrations.get(socket.id);
    if (!regs) return;
    const idx = regs.findIndex((r) => r.topic === topic && r.key === key);
    if (idx === -1) return;

    const [reg] = regs.splice(idx, 1);
    if (regs.length === 0) {
      socketRegistrations.delete(socket.id);
    }

    const removed = removeInternal(reg.topic, reg.key, reg.phxRef);
    if (removed) {
      const leaves: PresenceState<TMeta> = {};
      addEntryToDiff(leaves, reg.key, removed);
      deliverDiff(reg.topic, {}, leaves);

      await pubSub.broadcast<PresenceSyncEnvelope<TMeta>>(syncTopicFor(reg.topic), {
        type: "leave",
        senderId: instanceId,
        topic: reg.topic,
        key: reg.key,
        phxRef: reg.phxRef,
      });
    }
  }

  async function heartbeat(socket: AnyPresenceSocket, topic?: string): Promise<void> {
    if (!socket.connected) return;
    const regs = socketRegistrations.get(socket.id);
    if (!regs || regs.length === 0) return;

    const now = Date.now();
    const byTopic = new Map<string, Array<{ key: string; phxRef: string; updatedAt: number }>>();

    for (const reg of regs) {
      if (topic && reg.topic !== topic) continue;
      const entry = topicEntries.get(reg.topic)?.get(reg.key)?.get(reg.phxRef);
      if (entry) {
        entry.meta = { ...entry.meta, updated_at: now };
        let listForTopic = byTopic.get(reg.topic);
        if (!listForTopic) {
          listForTopic = [];
          byTopic.set(reg.topic, listForTopic);
        }
        listForTopic.push({ key: reg.key, phxRef: reg.phxRef, updatedAt: now });
      }
    }

    for (const [t, refs] of byTopic.entries()) {
      await pubSub.broadcast<PresenceSyncEnvelope<TMeta>>(syncTopicFor(t), {
        type: "heartbeat",
        senderId: instanceId,
        topic: t,
        refs,
      });
    }
  }

  function startHeartbeat(
    socket: AnyPresenceSocket,
    topic: string,
    intervalMs: number = Math.max(5_000, Math.floor(ttlMs / 3))
  ): () => void {
    if (!socket.connected) {
      return () => {};
    }
    const timer = setInterval(() => {
      void heartbeat(socket, topic);
      pruneExpired(topic);
    }, intervalMs);

    const stop = () => {
      clearInterval(timer);
      socketDisposers.get(socket.id)?.delete(stop);
    };

    let disposers = socketDisposers.get(socket.id);
    if (!disposers) {
      disposers = new Set();
      socketDisposers.set(socket.id, disposers);
    }
    disposers.add(stop);
    return stop;
  }

  async function terminate(socketId: string): Promise<void> {
    const disposers = socketDisposers.get(socketId);
    if (disposers) {
      for (const stop of [...disposers]) {
        stop();
      }
      socketDisposers.delete(socketId);
    }

    const regs = socketRegistrations.get(socketId);
    if (regs) {
      socketRegistrations.delete(socketId);
      for (const reg of regs) {
        const removed = removeInternal(reg.topic, reg.key, reg.phxRef);
        if (removed) {
          const leaves: PresenceState<TMeta> = {};
          addEntryToDiff(leaves, reg.key, removed);
          deliverDiff(reg.topic, {}, leaves);
          await pubSub.broadcast<PresenceSyncEnvelope<TMeta>>(syncTopicFor(reg.topic), {
            type: "leave",
            senderId: instanceId,
            topic: reg.topic,
            key: reg.key,
            phxRef: reg.phxRef,
          });
        }
      }
    }

    for (const [topic, subs] of [...localSubscribers.entries()]) {
      if (subs.delete(socketId) && subs.size === 0) {
        localSubscribers.delete(topic);
        const subId = syncSubIds.get(topic);
        if (subId) {
          syncSubIds.delete(topic);
          await pubSub.unsubscribe(syncTopicFor(topic), subId);
        }
      }
    }
  }

  return {
    ttlMs,
    subscribe,
    unsubscribe,
    track,
    update,
    untrack,
    list,
    heartbeat,
    pruneExpired,
    startHeartbeat,
    terminate,
  };
}
