import { Phx } from "../protocol/phx";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const SIZES_HEADER_BYTES = 5;

function toUint8Array(data: Buffer | Uint8Array | ArrayBuffer): Uint8Array {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

/**
 * BinaryUploadSerDe is a pure Web-Standard serializer/deserializer for Phoenix V2 binary upload frames.
 */
export class BinaryUploadSerDe {
  /**
   * Deserialize a binary upload message into a Phx.UploadMsg.
   * Enforces strict header bounds validation before slicing.
   * @param data Buffer, Uint8Array, or ArrayBuffer of binary data
   * @returns the Phx.UploadMsg
   */
  deserialize(data: Buffer | Uint8Array | ArrayBuffer): Phx.UploadMsg {
    const bytes = toUint8Array(data);
    if (bytes.byteLength < SIZES_HEADER_BYTES) {
      throw new Error(
        `Malformed binary upload frame: expected at least ${SIZES_HEADER_BYTES} bytes, got ${bytes.byteLength}`
      );
    }

    const startSize = bytes[0];
    if (startSize !== 0) {
      throw new Error(`Unexpected startSize from uploadBinary: ${startSize}`);
    }

    const joinRefSize = bytes[1];
    const messageRefSize = bytes[2];
    const topicSize = bytes[3];
    const eventSize = bytes[4];
    const headerLength = joinRefSize + messageRefSize + topicSize + eventSize;
    const dataStartIndex = SIZES_HEADER_BYTES + headerLength;

    if (dataStartIndex > bytes.byteLength) {
      throw new Error(
        `Malformed binary upload frame: header requires ${dataStartIndex} bytes but frame only has ${bytes.byteLength} bytes`
      );
    }

    let offset = SIZES_HEADER_BYTES;
    const joinRef = textDecoder.decode(bytes.subarray(offset, offset + joinRefSize));
    offset += joinRefSize;
    const msgRef = textDecoder.decode(bytes.subarray(offset, offset + messageRefSize));
    offset += messageRefSize;
    const topic = textDecoder.decode(bytes.subarray(offset, offset + topicSize));
    offset += topicSize;
    const event = textDecoder.decode(bytes.subarray(offset, offset + eventSize));

    const payload = bytes.subarray(dataStartIndex);
    return {
      joinRef,
      msgRef,
      topic,
      event,
      payload,
    };
  }

  /**
   * Serialize a Phx.UploadMsg into a Uint8Array (Phoenix V2 binary push frame).
   * @param value a Phx.UploadMsg
   * @returns a Uint8Array of binary data
   */
  serialize(value: Phx.UploadMsg): Uint8Array {
    const joinRefBytes = textEncoder.encode(value.joinRef);
    const msgRefBytes = textEncoder.encode(value.msgRef);
    const topicBytes = textEncoder.encode(value.topic);
    const eventBytes = textEncoder.encode(value.event);

    if (
      joinRefBytes.byteLength > 255 ||
      msgRefBytes.byteLength > 255 ||
      topicBytes.byteLength > 255 ||
      eventBytes.byteLength > 255
    ) {
      throw new Error("Malformed binary upload frame: header field exceeds maximum 255-byte length");
    }

    const payloadBytes = toUint8Array(value.payload);
    const headerLength =
      joinRefBytes.byteLength + msgRefBytes.byteLength + topicBytes.byteLength + eventBytes.byteLength;
    const out = new Uint8Array(SIZES_HEADER_BYTES + headerLength + payloadBytes.byteLength);

    out[0] = 0;
    out[1] = joinRefBytes.byteLength;
    out[2] = msgRefBytes.byteLength;
    out[3] = topicBytes.byteLength;
    out[4] = eventBytes.byteLength;

    let offset = SIZES_HEADER_BYTES;
    out.set(joinRefBytes, offset);
    offset += joinRefBytes.byteLength;
    out.set(msgRefBytes, offset);
    offset += msgRefBytes.byteLength;
    out.set(topicBytes, offset);
    offset += topicBytes.byteLength;
    out.set(eventBytes, offset);
    offset += eventBytes.byteLength;
    out.set(payloadBytes, offset);

    return out;
  }
}
