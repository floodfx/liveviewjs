import type {
  RedisClientOptions,
  RedisClientType,
  RedisFunctions,
  RedisModules,
  RedisScripts,
} from "redis";
import { PubSub, PubSubPayload, SubscriberFunction } from "../server";

type RedisClient = RedisClientType<RedisModules, RedisFunctions, RedisScripts>;
type RedisModule = {
  createClient: (options?: RedisClientOptions) => RedisClient;
};

/**
 * A PubSub implementation that uses Redis as a backend.
 * e.g. new RedisPubSub({ url: process.env.REDIS_URL || "redis://localhost:6379" })
 *
 * The `redis` package is loaded lazily so importing `liveviewjs/node` does not
 * require `redis` unless `RedisPubSub` is instantiated.
 */
export class RedisPubSub implements PubSub {
  private options: RedisClientOptions;
  private redisPromise: Promise<RedisClient> | null = null;
  private subscribers: { [key: string]: { topic: string; client: RedisClient } } = {};

  constructor(options: RedisClientOptions) {
    this.options = options;
  }

  private async getClient(): Promise<RedisClient> {
    if (!this.redisPromise) {
      this.redisPromise = (async () => {
        const redisMod = (await import("redis")) as unknown as RedisModule;
        const client = redisMod.createClient(this.options);
        await client.connect();
        return client;
      })();
    }
    const client = await this.redisPromise;
    if (!client.isOpen) {
      await client.connect();
    }
    return client;
  }

  private async closeClient(client: RedisClient): Promise<void> {
    try {
      if (typeof client.quit === "function") {
        await client.quit();
        return;
      }
    } catch {
      // fall back to disconnect
    }
    if (typeof client.disconnect === "function") {
      await client.disconnect();
    }
  }

  public async subscribe<T = any>(
    topic: string,
    subscriber: SubscriberFunction<T>
  ): Promise<string> {
    const baseClient = await this.getClient();
    // create new connection for each subscription
    const redisSub = baseClient.duplicate();
    await redisSub.connect();

    // parse data to JSON before passing to subscriber
    await redisSub.subscribe(topic, (data: string) => {
      subscriber(JSON.parse(data) as T);
    });

    // store connection id for unsubscribe and return for caller
    const subscriptionId = globalThis.crypto.randomUUID();
    this.subscribers[subscriptionId] = { topic, client: redisSub };
    return subscriptionId;
  }

  public async broadcast<T = any>(topic: string, data: T): Promise<void> {
    const client = await this.getClient();
    await client.publish(topic, JSON.stringify(data));
  }

  public async unsubscribe(topic: string, subscriberId: string): Promise<void> {
    // look up redis connection from subscriber id
    const entry = this.subscribers[subscriberId];
    if (!entry) return;
    delete this.subscribers[subscriberId];
    try {
      await entry.client.unsubscribe(topic);
    } finally {
      await this.closeClient(entry.client);
    }
  }

  public async close(): Promise<void> {
    const entries = Object.values(this.subscribers);
    this.subscribers = {};
    for (const entry of entries) {
      try {
        await entry.client.unsubscribe(entry.topic);
      } catch {
        // ignore unsubscribe error during close
      }
      await this.closeClient(entry.client);
    }
    if (this.redisPromise) {
      const basePromise = this.redisPromise;
      this.redisPromise = null;
      try {
        const baseClient = await basePromise;
        await this.closeClient(baseClient);
      } catch {
        // ignore base close errors
      }
    }
  }
}
