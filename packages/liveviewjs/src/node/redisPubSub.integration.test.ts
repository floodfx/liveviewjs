import { RedisPubSub } from "./redisPubSub";

const REDIS_URL = process.env.REDIS_URL;
const describeRedis = REDIS_URL ? describe : describe.skip;

function uniqueTopic(name: string): string {
  return `liveviewjs:test:${name}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

async function waitFor<T>(
  predicate: () => T | false | undefined,
  timeoutMs: number = 5_000,
  label: string = "condition"
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = predicate();
    if (result) {
      return result;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`);
}

describeRedis("RedisPubSub integration (live Redis)", () => {
  const instances: RedisPubSub[] = [];

  function createPubSub(): RedisPubSub {
    const pubSub = new RedisPubSub({ url: REDIS_URL });
    instances.push(pubSub);
    return pubSub;
  }

  afterEach(async () => {
    while (instances.length > 0) {
      const instance = instances.pop();
      if (instance) {
        await instance.close();
      }
    }
  });

  test("subscribe and broadcast deliver JSON payloads on matching topics only", async () => {
    const pubSub = createPubSub();
    const topicA = uniqueTopic("basic-a");
    const topicB = uniqueTopic("basic-b");

    const receivedA: Array<{ type: string; count: number; nested: { ok: boolean } }> = [];
    const receivedB: Array<unknown> = [];

    await pubSub.subscribe(topicA, (payload) => {
      receivedA.push(payload);
    });
    await pubSub.subscribe(topicB, (payload) => {
      receivedB.push(payload);
    });

    await pubSub.broadcast(topicA, { type: "ping", count: 1, nested: { ok: true } });

    await waitFor(() => receivedA.length === 1, 5_000, "topicA message delivery");
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(receivedA).toEqual([{ type: "ping", count: 1, nested: { ok: true } }]);
    expect(receivedB).toEqual([]);
  });

  test("multiple subscribers on the same topic and across instances receive broadcasts", async () => {
    const pubSubA = createPubSub();
    const pubSubB = createPubSub();
    const topic = uniqueTopic("multi-sub");

    const sub1: Array<{ seq: number; from: string }> = [];
    const sub2: Array<{ seq: number; from: string }> = [];
    const subRemote: Array<{ seq: number; from: string }> = [];

    await pubSubA.subscribe(topic, (msg) => {
      sub1.push(msg);
    });
    await pubSubA.subscribe(topic, (msg) => {
      sub2.push(msg);
    });
    await pubSubB.subscribe(topic, (msg) => {
      subRemote.push(msg);
    });

    await pubSubA.broadcast(topic, { seq: 1, from: "A" });
    await pubSubB.broadcast(topic, { seq: 2, from: "B" });

    await waitFor(
      () => sub1.length === 2 && sub2.length === 2 && subRemote.length === 2,
      5_000,
      "all subscribers receiving both broadcasts"
    );

    const expected = [
      { seq: 1, from: "A" },
      { seq: 2, from: "B" },
    ];
    expect(sub1).toEqual(expected);
    expect(sub2).toEqual(expected);
    expect(subRemote).toEqual(expected);
  });

  test("unsubscribe stops delivery for removed subscriber while others continue receiving", async () => {
    const pubSub = createPubSub();
    const topic = uniqueTopic("unsub");

    const removedMessages: Array<{ step: string }> = [];
    const activeMessages: Array<{ step: string }> = [];

    const subIdToRemove = await pubSub.subscribe(topic, (msg) => {
      removedMessages.push(msg);
    });
    const activeSubId = await pubSub.subscribe(topic, (msg) => {
      activeMessages.push(msg);
    });

    await pubSub.broadcast(topic, { step: "before" });
    await waitFor(
      () => removedMessages.length === 1 && activeMessages.length === 1,
      5_000,
      "initial delivery before unsubscribe"
    );

    await pubSub.unsubscribe(topic, subIdToRemove);
    // Unsubscribing an already-removed or unknown subscription ID is a safe no-op
    await pubSub.unsubscribe(topic, subIdToRemove);
    await pubSub.unsubscribe(topic, "non-existent-subscription-id");

    await pubSub.broadcast(topic, { step: "after" });
    await waitFor(() => activeMessages.length === 2, 5_000, "active subscriber receiving second message");
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(removedMessages).toEqual([{ step: "before" }]);
    expect(activeMessages).toEqual([{ step: "before" }, { step: "after" }]);

    await pubSub.unsubscribe(topic, activeSubId);
  });

  test("reconnects cleanly after close() for both subscribe and broadcast", async () => {
    const pubSub = createPubSub();
    const peerPubSub = createPubSub();
    const topic = uniqueTopic("reconnect");

    const beforeClose: Array<{ phase: string }> = [];
    await pubSub.subscribe(topic, (msg) => {
      beforeClose.push(msg);
    });
    await pubSub.broadcast(topic, { phase: "initial" });
    await waitFor(() => beforeClose.length === 1, 5_000, "initial message before close");

    await pubSub.close();

    // After close(), the same RedisPubSub instance must reconnect on subscribe & broadcast
    const afterReconnect: Array<{ phase: string }> = [];
    const peerReceived: Array<{ phase: string }> = [];
    await pubSub.subscribe(topic, (msg) => {
      afterReconnect.push(msg);
    });
    await peerPubSub.subscribe(topic, (msg) => {
      peerReceived.push(msg);
    });

    await pubSub.broadcast(topic, { phase: "reconnected" });
    await waitFor(
      () => afterReconnect.length === 1 && peerReceived.length === 1,
      5_000,
      "message delivery after reconnect"
    );

    expect(beforeClose).toEqual([{ phase: "initial" }]);
    expect(afterReconnect).toEqual([{ phase: "reconnected" }]);
    expect(peerReceived).toEqual([{ phase: "reconnected" }]);
  });
});
