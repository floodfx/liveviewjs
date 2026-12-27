import { PubSub, PubSubPayload, SubscriberFunction } from "./pubSub";
import { SingleProcessPubSub } from "./singleProcessPubSub";

export type RemoteUnsubscribe = () => void | Promise<void>;

/**
 * Runtime-neutral transport contract for distributed PubSub backends
 * (e.g. Redis, NATS, Postgres LISTEN/NOTIFY, Cloudflare Durable Objects, etc.).
 */
export interface PubSubAdapter {
  /**
   * Publishes a serialized payload to the remote broker for the given topic.
   */
  publish(topic: string, serialized: string): void | Promise<void>;
  /**
   * Opens a remote subscription for the given topic and invokes `onMessage`
   * whenever a serialized payload arrives from the broker.
   * May optionally return an unsubscribe cleanup function.
   */
  subscribe(
    topic: string,
    onMessage: (serialized: string) => void
  ): void | RemoteUnsubscribe | Promise<void | RemoteUnsubscribe>;
  /**
   * Optional explicit unsubscribe hook invoked when the last local subscriber leaves `topic`.
   */
  unsubscribe?(topic: string): void | Promise<void>;
  /**
   * Optional teardown hook invoked when `close()` is called.
   */
  close?(): void | Promise<void>;
}

export interface DistributedPubSubOptions {
  serialize?: (data: unknown) => string;
  deserialize?: (raw: string) => unknown;
}

export interface DistributedPubSub extends PubSub {
  subscriberCount(topic?: string): number;
  close(): Promise<void>;
}

/**
 * Wraps a `PubSubAdapter` with local `SingleProcessPubSub` fan-out and automatic per-topic
 * reference counting: a remote topic subscription opens on the first local subscriber (0 -> 1)
 * and closes automatically when the last local subscriber disconnects (1 -> 0).
 */
export function createDistributedPubSub(
  adapter: PubSubAdapter,
  options?: DistributedPubSubOptions
): DistributedPubSub {
  const serialize = options?.serialize ?? ((data: unknown) => JSON.stringify(data));
  const deserialize = options?.deserialize ?? ((raw: string) => JSON.parse(raw));
  const local = new SingleProcessPubSub({ isolated: true });
  const topicSubscribers = new Map<string, Set<string>>();
  const remoteUnsubs = new Map<string, RemoteUnsubscribe>();
  const pendingSubscribes = new Map<string, Promise<void>>();

  async function ensureRemoteSubscribed(topic: string): Promise<void> {
    if (remoteUnsubs.has(topic)) {
      return;
    }
    let pending = pendingSubscribes.get(topic);
    if (!pending) {
      pending = (async () => {
        const unsub = await adapter.subscribe(topic, (serialized: string) => {
          try {
            const payload = deserialize(serialized) as PubSubPayload;
            void local.broadcast(topic, payload);
          } catch (err) {
            console.error("Failed to deserialize distributed PubSub message for topic", topic, err);
          }
        });
        // If all local subscribers already left while subscribe was in flight, clean up immediately
        const active = topicSubscribers.get(topic);
        if (!active || active.size === 0) {
          if (typeof unsub === "function") {
            await unsub();
          }
          if (adapter.unsubscribe) {
            await adapter.unsubscribe(topic);
          }
          return;
        }
        remoteUnsubs.set(topic, typeof unsub === "function" ? unsub : () => {});
      })();
      pendingSubscribes.set(topic, pending);
      try {
        await pending;
      } finally {
        pendingSubscribes.delete(topic);
      }
    } else {
      await pending;
    }
  }

  return {
    async subscribe<T = any>(
      topic: string,
      subscriber: SubscriberFunction<T>
    ): Promise<string> {
      const subId = await local.subscribe(topic, subscriber);
      let subs = topicSubscribers.get(topic);
      if (!subs) {
        subs = new Set();
        topicSubscribers.set(topic, subs);
      }
      const isFirst = subs.size === 0;
      subs.add(subId);
      if (isFirst) {
        try {
          await ensureRemoteSubscribed(topic);
        } catch (err) {
          subs.delete(subId);
          if (subs.size === 0) {
            topicSubscribers.delete(topic);
          }
          await local.unsubscribe(topic, subId);
          throw err;
        }
      } else if (pendingSubscribes.has(topic)) {
        await pendingSubscribes.get(topic);
      }
      return subId;
    },

    async broadcast<T = any>(topic: string, data: T): Promise<void> {
      await adapter.publish(topic, serialize(data));
    },

    async unsubscribe(topic: string, subscriberId: string): Promise<void> {
      const subs = topicSubscribers.get(topic);
      if (!subs || !subs.has(subscriberId)) {
        return;
      }
      subs.delete(subscriberId);
      await local.unsubscribe(topic, subscriberId);

      if (subs.size === 0) {
        topicSubscribers.delete(topic);
        const remoteUnsub = remoteUnsubs.get(topic);
        remoteUnsubs.delete(topic);
        if (remoteUnsub) {
          await remoteUnsub();
        }
        if (adapter.unsubscribe) {
          await adapter.unsubscribe(topic);
        }
      }
    },

    subscriberCount(topic?: string): number {
      return local.subscriberCount(topic);
    },

    async close(): Promise<void> {
      const topics = Array.from(topicSubscribers.keys());
      topicSubscribers.clear();
      for (const topic of topics) {
        const remoteUnsub = remoteUnsubs.get(topic);
        remoteUnsubs.delete(topic);
        if (remoteUnsub) {
          await remoteUnsub();
        }
        if (adapter.unsubscribe) {
          await adapter.unsubscribe(topic);
        }
      }
      await local.close();
      if (adapter.close) {
        await adapter.close();
      }
    },
  };
}
