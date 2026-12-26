import crypto from "node:crypto";
import type {
  RedisClientOptions,
  RedisClientType,
  RedisFunctions,
  RedisModules,
  RedisScripts,
} from "redis";
import { Publisher, Subscriber, SubscriberFunction } from "../server";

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
export class RedisPubSub implements Subscriber, Publisher {
  private options: RedisClientOptions;
  private redisPromise: Promise<RedisClient> | null = null;
  private subscribers: { [key: string]: RedisClient } = {};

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

  public async subscribe<T>(topic: string, subscriber: SubscriberFunction<T>): Promise<string> {
    const baseClient = await this.getClient();
    // create new connection for each subscription
    const redisSub = baseClient.duplicate();
    await redisSub.connect();

    // parse data to JSON before passing to subscriber
    await redisSub.subscribe(topic, (data: string) => {
      subscriber(JSON.parse(data) as T);
    });

    // store connection id for unsubscribe and return for caller
    const subscriptionId = crypto.randomBytes(10).toString("hex");
    this.subscribers[subscriptionId] = redisSub;
    return subscriptionId;
  }

  public async broadcast<T>(topic: string, data: T): Promise<void> {
    const client = await this.getClient();
    await client.publish(topic, JSON.stringify(data));
  }

  public async unsubscribe(topic: string, subscriberId: string): Promise<void> {
    // look up redis connection from subscriber id
    const redisSub = this.subscribers[subscriberId];
    if (!redisSub) return;
    await redisSub.unsubscribe(topic);
    // remove subscriber from subscribers
    delete this.subscribers[subscriberId];
  }
}
