import { PubSub, PubSubPayload, SubscriberFunction } from "./pubSub";
import { SingleProcessPubSub } from "./singleProcessPubSub";

export interface BroadcastChannelPubSubOptions {
  /**
   * Prefix applied to underlying BroadcastChannel names.
   * Defaults to `"liveviewjs:pubsub:"`.
   */
  channelPrefix?: string;
}

/**
 * Web-Standard `BroadcastChannel`-backed PubSub for cross-worker / cross-tab fan-out.
 * Gracefully falls back to local `SingleProcessPubSub` when `globalThis.BroadcastChannel`
 * is unavailable in the host runtime.
 */
export class BroadcastChannelPubSub implements PubSub {
  #local = new SingleProcessPubSub({ isolated: true });
  #channels = new Map<string, BroadcastChannel>();
  #channelPrefix: string;

  constructor(options?: BroadcastChannelPubSubOptions) {
    this.#channelPrefix = options?.channelPrefix ?? "liveviewjs:pubsub:";
  }

  #hasBroadcastChannel(): boolean {
    return typeof globalThis.BroadcastChannel === "function";
  }

  #channelName(topic: string): string {
    return `${this.#channelPrefix}${topic}`;
  }

  public async subscribe<T = any>(
    topic: string,
    subscriber: SubscriberFunction<T>
  ): Promise<string> {
    const subId = await this.#local.subscribe(topic, subscriber);
    if (this.#hasBroadcastChannel() && !this.#channels.has(topic)) {
      const channel = new globalThis.BroadcastChannel(this.#channelName(topic));
      channel.onmessage = (event: MessageEvent) => {
        void this.#local.broadcast(topic, event.data as PubSubPayload);
      };
      this.#channels.set(topic, channel);
    }
    return subId;
  }

  public async broadcast<T = any>(topic: string, data: T): Promise<void> {
    // Deliver locally first (BroadcastChannel does not echo to the posting instance)
    await this.#local.broadcast(topic, data);
    if (!this.#hasBroadcastChannel()) {
      return;
    }
    const existing = this.#channels.get(topic);
    if (existing) {
      existing.postMessage(data);
    } else {
      const tempChannel = new globalThis.BroadcastChannel(this.#channelName(topic));
      try {
        tempChannel.postMessage(data);
      } finally {
        tempChannel.close();
      }
    }
  }

  public async unsubscribe(topic: string, subscriberId: string): Promise<void> {
    await this.#local.unsubscribe(topic, subscriberId);
    if (this.#local.subscriberCount(topic) === 0) {
      const channel = this.#channels.get(topic);
      if (channel) {
        this.#channels.delete(topic);
        channel.close();
      }
    }
  }

  public subscriberCount(topic?: string): number {
    return this.#local.subscriberCount(topic);
  }

  public async close(): Promise<void> {
    for (const channel of this.#channels.values()) {
      channel.close();
    }
    this.#channels.clear();
    await this.#local.close();
  }
}
