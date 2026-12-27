import { SerDe, SessionData } from "../server";
import { WebHmacSerDe } from "../web";

/**
 * Session data serializer/deserializer for Node using JWT tokens.
 */
export class NodeJwtSerDe implements SerDe {
  #serDe: WebHmacSerDe;

  constructor(secretOrPrivateKey: string, options?: { maxTokenLength?: number }) {
    this.#serDe = new WebHmacSerDe(secretOrPrivateKey, options);
  }

  deserialize<T extends SessionData>(data: string): Promise<T> {
    return this.#serDe.deserialize<T>(data);
  }

  serialize<T extends SessionData>(data: T): Promise<string> {
    return this.#serDe.serialize<T>(data);
  }
}
