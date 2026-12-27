import { nanoid } from "nanoid";
import { PubSub, PubSubPayload, SubscriberFunction } from "./pubSub";

export interface SingleProcessPubSubOptions {
  /**
   * When `true`, creates an isolated in-memory topic map instead of sharing
   * the default process-wide in-memory bus. Useful for unit tests and multi-tenant isolation.
   * Defaults to `false` for backwards compatibility with existing single-process apps.
   */
  isolated?: boolean;
}

const defaultTopicBus = new Map<string, Map<string, SubscriberFunction<any>>>();

/**
 * Pure Web-Standard in-memory PubSub (zero Node `events` dependency).
 * Works identically on Node, Bun, and Cloudflare Workers (`workerd`).
 */
export class SingleProcessPubSub implements PubSub {
  #topics: Map<string, Map<string, SubscriberFunction<any>>>;

  constructor(options?: SingleProcessPubSubOptions) {
    this.#topics = options?.isolated ? new Map() : defaultTopicBus;
  }

  public async subscribe<T = any>(
    topic: string,
    subscriber: SubscriberFunction<T>
  ): Promise<string> {
    const subId =
      typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : nanoid();
    let topicSubs = this.#topics.get(topic);
    if (!topicSubs) {
      topicSubs = new Map();
      this.#topics.set(topic, topicSubs);
    }
    topicSubs.set(subId, subscriber as SubscriberFunction<any>);
    return subId;
  }

  public async broadcast<T = any>(topic: string, data: T): Promise<void> {
    const topicSubs = this.#topics.get(topic);
    if (!topicSubs || topicSubs.size === 0) {
      return;
    }
    // Snapshot listeners so subscribe/unsubscribe during broadcast cannot corrupt iteration
    const listeners = Array.from(topicSubs.values());
    for (const listener of listeners) {
      try {
        await listener(data);
      } catch (err) {
        console.error("PubSub subscriber threw while handling topic", topic, err);
      }
    }
  }

  public async unsubscribe(topic: string, subscriberId: string): Promise<void> {
    const topicSubs = this.#topics.get(topic);
    if (!topicSubs) {
      return;
    }
    topicSubs.delete(subscriberId);
    if (topicSubs.size === 0) {
      this.#topics.delete(topic);
    }
  }

  /**
   * Returns the number of active subscribers for a specific topic, or across all topics when omitted.
   */
  public subscriberCount(topic?: string): number {
    if (topic !== undefined) {
      return this.#topics.get(topic)?.size ?? 0;
    }
    let total = 0;
    for (const subs of this.#topics.values()) {
      total += subs.size;
    }
    return total;
  }

  public async close(): Promise<void> {
    this.#topics.clear();
  }
}
