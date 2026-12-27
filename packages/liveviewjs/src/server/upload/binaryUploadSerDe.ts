import { Phx } from "../protocol/phx";

const textDecoder = new TextDecoder();

/**
 * BinaryUploadSerDe is a serializer/deserializer for binary (file) uploads from LiveViews.
 */
export class BinaryUploadSerDe {
  /**
   * Deserialize a binary upload message into a Phx.UploadMsg.
   * @param data Buffer or Uint8Array of binary data
   * @returns the Phx.UploadMsg
   */
  deserialize(data: Buffer | Uint8Array): Phx.UploadMsg {
    // read first 5 bytes to get sizes of parts
    const sizesOffset = 5;
    const sizes = data.subarray(0, sizesOffset);
    const startSize = sizes[0];
    // istanbul ignore next
    if (startSize !== 0) {
      // istanbul ignore next
      throw Error(`Unexpected startSize from uploadBinary: ${sizes[0]}`);
    }
    const joinRefSize = sizes[1];
    const messageRefSize = sizes[2];
    const topicSize = sizes[3];
    const eventSize = sizes[4];

    // read header and header parts
    const headerLength = startSize + joinRefSize + messageRefSize + topicSize + eventSize;
    const header = textDecoder.decode(data.subarray(sizesOffset, sizesOffset + headerLength));
    let start = 0;
    let end = joinRefSize;
    const joinRef = header.slice(0, end);
    start += joinRefSize;
    end += messageRefSize;
    const msgRef = header.slice(start, end);
    start += messageRefSize;
    end += topicSize;
    const topic = header.slice(start, end);
    start += topicSize;
    end += eventSize;
    const event = header.slice(start, end);

    // adjust data index based on message length
    const dataStartIndex = sizesOffset + headerLength;

    // get rest of data
    const payload = data.subarray(dataStartIndex) as Buffer;
    return {
      joinRef,
      msgRef,
      topic,
      event,
      payload,
    };
  }
  /**
   * Serialize a Phx.UploadMsg into a Buffer. (typically used for testing)
   * @param value a Phx.UploadMsg
   * @returns a Buffer of binary data
   */
  serialize(value: Phx.UploadMsg): Buffer {
    const { joinRef, msgRef, topic, event, payload } = value;
    const joinRefSize = Buffer.byteLength(joinRef);
    const messageRefSize = Buffer.byteLength(msgRef);
    const topicSize = Buffer.byteLength(topic);
    const eventSize = Buffer.byteLength(event);
    const dataLength = payload.length;
    const headerLength = joinRefSize + messageRefSize + topicSize + eventSize;
    const sizes = Buffer.from([0, joinRefSize, messageRefSize, topicSize, eventSize]);
    const header = Buffer.from(`${joinRef}${msgRef}${topic}${event}`);
    const buffer = Buffer.concat([sizes, header, payload], sizes.length + headerLength + dataLength);
    return buffer;
  }
}
