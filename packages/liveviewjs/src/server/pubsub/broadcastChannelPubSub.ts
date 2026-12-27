import { PubSub, PubSubPayload, SubscriberFunction } from "./pubSub";
import { SingleProcessPubSub } from "./singleProcessPubSub";

export interface BroadcastChannelPubSubOptions {
  /**
   * Prefix applied to underlying BroadcastChannel names.
   * Defaults to `"liveviewjs:pubsub:"`.
   */
  channelPrefix?: string;
}

const fallbackRegistry = new Map<string, Set<BroadcastChannelPubSub>>();

/**
 * Web-Standard `BroadcastChannel`-backed PubSub for cross-worker / cross-tab / cross-iframe fan-out.
 * Falls back to a clean in-process registry when `globalThis.BroadcastChannel` is unavailable so
 * multiple instances on the same channel prefix still share broadcasts without duplicate local delivery.
 *
 * @example
 * ```ts
 * import { BroadcastChannelPubSub } from "liveviewjs/wasm";
 *
 * const pubSub = new BroadcastChannelPubSub();
 * const subId = await pubSub.subscribe("room:lobby", (msg) => console.log(msg));
 * await pubSub.broadcast("room:lobby", { type: "hello" });
 * await pubSub.unsubscribe("room:lobby", subId);
 * await pubSub.close();
 * ```
 */
export class BroadcastChannelPubSub implements PubSub {
  #local = new SingleProcessPubSub({ isolated: true });
  #channels = new Map<string, BroadcastChannel>();
  #fallbackTopics = new Set<string>();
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

  #registerFallback(topic: string): void {
    const channelName = this.#channelName(topic);
    let peers = fallbackRegistry.get(channelName);
    if (!peers) {
      peers = new Set();
      fallbackRegistry.set(channelName, peers);
    }
    peers.add(this);
    this.#fallbackTopics.add(topic);
  }

  #unregisterFallback(topic: string): void {
    const channelName = this.#channelName(topic);
    const peers = fallbackRegistry.get(channelName);
    if (peers) {
      peers.delete(this);
      if (peers.size === 0) {
        fallbackRegistry.delete(channelName);
      }
    }
    this.#fallbackTopics.delete(topic);
  }

  #deliverFromPeer(topic: string, data: PubSubPayload): void {
    void this.#local.broadcast(topic, data);
  }

  public async subscribe<T = any>(
    topic: string,
    subscriber: SubscriberFunction<T>
  ): Promise<string> {
    const subId = await this.#local.subscribe(topic, subscriber);
    if (this.#hasBroadcastChannel()) {
      if (!this.#channels.has(topic)) {
        const channel = new globalThis.BroadcastChannel(this.#channelName(topic));
        channel.onmessage = (event: MessageEvent) => {
          this.#deliverFromPeer(topic, event.data as PubSubPayload);
        };
        this.#channels.set(topic, channel);
      }
    } else {
      this.#registerFallback(topic);
    }
    return subId;
  }

  public async broadcast<T = any>(topic: string, data: T): Promise<void> {
    // Deliver locally first (BroadcastChannel does not echo to the posting instance)
    await this.#local.broadcast(topic, data);
    if (!this.#hasBroadcastChannel()) {
      const peers = fallbackRegistry.get(this.#channelName(topic));
      if (peers) {
        for (const peer of peers) {
          if (peer !== this) {
            peer.#deliverFromPeer(topic, data as PubSubPayload);
          }
        }
      }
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
      this.#unregisterFallback(topic);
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
    for (const topic of [...this.#fallbackTopics]) {
      this.#unregisterFallback(topic);
    }
    await this.#local.close();
  }
}
