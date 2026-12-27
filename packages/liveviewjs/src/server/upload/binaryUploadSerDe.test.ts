import { Phx } from "../protocol/phx";
import { BinaryUploadSerDe } from "./binaryUploadSerDe";

describe("binary upload serde test", () => {
  it("live_img_preview", () => {
    const serDe = new BinaryUploadSerDe();

    const byteSize = 1000;
    const parts: Phx.UploadMsg = {
      joinRef: "joinRef",
      msgRef: "msgRef",
      topic: "lvu:$0",
      event: "binary_upload",
      payload: Buffer.alloc(byteSize),
    };
    const data = serDe.serialize(parts);
    expect(data).toBeInstanceOf(Uint8Array);
    expect(data.length).toBe(
      1000 + // data length
        5 + // size header
        parts.joinRef.length +
        parts.msgRef.length +
        parts.topic.length +
        parts.event.length
    );

    const parts2 = serDe.deserialize(data);
    expect(parts2.joinRef).toBe(parts.joinRef);
    expect(parts2.msgRef).toBe(parts.msgRef);
    expect(parts2.topic).toBe(parts.topic);
    expect(parts2.event).toBe(parts.event);
    expect(parts2.payload.length).toBe(byteSize);
  });

  it("round-trips pure Uint8Array and ArrayBuffer frames", () => {
    const serDe = new BinaryUploadSerDe();
    const payload = new Uint8Array([0, 1, 2, 3, 254, 255]);
    const serialized = serDe.serialize({
      joinRef: "2",
      msgRef: "7",
      topic: "lvu:0",
      event: "chunk",
      payload,
    });

    const fromUint8 = serDe.deserialize(serialized);
    expect(fromUint8.joinRef).toBe("2");
    expect(fromUint8.msgRef).toBe("7");
    expect(fromUint8.topic).toBe("lvu:0");
    expect(fromUint8.event).toBe("chunk");
    expect(Array.from(fromUint8.payload)).toEqual([0, 1, 2, 3, 254, 255]);

    const exactBuffer = new Uint8Array(serialized).buffer;
    const fromArrayBuffer = serDe.deserialize(exactBuffer);
    expect(Array.from(fromArrayBuffer.payload)).toEqual([0, 1, 2, 3, 254, 255]);
  });

  it("rejects truncated headers (< 5 bytes)", () => {
    const serDe = new BinaryUploadSerDe();
    expect(() => serDe.deserialize(new Uint8Array([]))).toThrow(/expected at least 5 bytes/i);
    expect(() => serDe.deserialize(new Uint8Array([0, 1, 2, 3]))).toThrow(/expected at least 5 bytes/i);
  });

  it("rejects non-zero startSize byte", () => {
    const serDe = new BinaryUploadSerDe();
    expect(() => serDe.deserialize(new Uint8Array([1, 0, 0, 0, 0]))).toThrow(/Unexpected startSize/i);
  });

  it("rejects frames whose declared header lengths exceed frame byteLength", () => {
    const serDe = new BinaryUploadSerDe();
    // Claims 10 + 10 + 10 + 10 = 40 header bytes, but only 3 bytes follow the 5-byte prefix
    const malformed = new Uint8Array([0, 10, 10, 10, 10, 65, 66, 67]);
    expect(() => serDe.deserialize(malformed)).toThrow(/exceeds|only has/i);
  });
});
