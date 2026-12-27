/** @jsxImportSource liveviewjs */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LiveFileInput, LiveImgPreview } from "../../jsx/upload";
import { NodeFileSystemAdaptor } from "../../node/fsAdaptor";
import { WebHmacSerDe } from "../../web";
import { MemoryFileSystemAdaptor, SessionFlashAdaptor } from "../adaptor";
import { createLiveView } from "../live";
import { Phx } from "../protocol/phx";
import { SingleProcessPubSub } from "../pubsub";
import { TestWsAdaptor } from "../test/wsAdaptor";
import { BinaryUploadSerDe } from "./binaryUploadSerDe";
import { UploadConfig, uploadErrors, uploadErrorToString } from "./uploadConfig";
import { WsHandler } from "../socket/ws/wsHandler";

function parseSent(send: jest.Mock): Array<any[]> {
  return send.mock.calls.map((call) => JSON.parse(call[0]));
}

describe("Upload lifecycle, security, and cross-runtime storage", () => {
  const serDe = new WebHmacSerDe("test-upload-secret-key-0123456789");
  const csrfToken = "csrf-upload-test";

  async function joinLiveView(
    liveView: ReturnType<typeof createLiveView>,
    fileSysAdaptor: MemoryFileSystemAdaptor
  ) {
    const send = jest.fn();
    const ws = new TestWsAdaptor(send);
    const handler = new WsHandler(ws, {
      router: { "/upload": liveView },
      fileSysAdaptor,
      serDe,
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });
    const sessionToken = await serDe.serialize({ _csrf_token: csrfToken });
    const topic = "lv:phx-upload-test";
    await handler.handleMsg([
      "1",
      "1",
      topic,
      "phx_join",
      {
        url: "http://localhost:4000/upload",
        params: { _csrf_token: csrfToken, _mounts: 0 },
        session: sessionToken,
        static: "",
      },
    ]);
    return { handler, send, ws, topic };
  }

  it("validates accept rules (wildcards, extensions, exact MIME, any) and recalculates too_many_files on cancel", () => {
    const config = new UploadConfig("docs", {
      accept: [".txt", "image/*", "APPLICATION/JSON"],
      maxEntries: 2,
      maxFileSize: 100,
    });

    config.putEntries([
      { ref: "0", name: "hello.TXT", type: "", size: 20, last_modified: 1 },
      { ref: "1", name: "photo.png", type: "image/png", size: 50, last_modified: 2 },
      { ref: "2", name: "data.json", type: "application/json", size: 150, last_modified: 3 },
      { ref: "3", name: "malware.exe", type: "application/octet-stream", size: 10, last_modified: 4 },
    ]);

    expect(uploadErrors(config)).toEqual(["too_many_files"]);
    expect(uploadErrors(config, config.entries[0])).toEqual([]);
    expect(uploadErrors(config, config.entries[1])).toEqual([]);
    expect(uploadErrors(config, config.entries[2])).toEqual(["too_large"]);
    expect(uploadErrors(config, config.entries[3])).toEqual(["not_accepted"]);
    expect(uploadErrorToString("too_large")).toBe("Too large");
    expect(uploadErrorToString("too_many_files")).toBe("Too many files");
    expect(uploadErrorToString("not_accepted")).toBe("Not allowed");
    expect(uploadErrorToString("external_client_failure")).toBe("External upload failed");

    // Remove two entries so entries.length === 2 <= max_entries
    config.removeEntry("2");
    config.removeEntry("3");
    expect(uploadErrors(config)).toEqual([]);
    expect(config.errorPairs).toEqual([]);

    // Accept "any" allows arbitrary files
    const anyConfig = new UploadConfig("anyFile", { accept: "any", max_entries: 1 });
    anyConfig.putEntries([{ ref: "0", name: "archive.bin", type: "application/x-custom", size: 10, last_modified: 1 }]);
    expect(anyConfig.errorPairs).toEqual([]);

    // maybeReplaceSoleEntry replaces sole entry when max_entries === 1
    const { replaced } = anyConfig.putEntries([
      { ref: "1", name: "next.bin", type: "application/x-custom", size: 12, last_modified: 2 },
    ]);
    expect(replaced).toHaveLength(1);
    expect(replaced[0].ref).toBe("0");
    expect(replaced[0].cancelled).toBe(true);
    expect(anyConfig.entries).toHaveLength(1);
    expect(anyConfig.entries[0].ref).toBe("1");
  });

  it("renders Phoenix 1.2.18 attributes in <LiveFileInput /> and <LiveImgPreview /> without data-phx-update=ignore on input", () => {
    const config = new UploadConfig("avatar", {
      accept: [".txt"],
      max_entries: 2,
      auto_upload: true,
      max_file_size: 50,
    });
    config.ref = "phx-up-1";
    config.putEntries([
      { ref: "0", name: "bad.exe", type: "application/octet-stream", size: 100, last_modified: 1 },
    ]);

    const inputHtml = LiveFileInput({ upload: config }).toString();
    expect(inputHtml).toContain(`id="phx-up-1"`);
    expect(inputHtml).toContain(`data-phx-hook="Phoenix.LiveFileUpload"`);
    expect(inputHtml).toContain(`data-phx-upload-ref="phx-up-1"`);
    expect(inputHtml).toContain(`data-phx-active-refs="0"`);
    expect(inputHtml).toContain(`data-phx-error-refs="0"`);
    expect(inputHtml).toContain(`data-phx-auto-upload`);
    expect(inputHtml).toContain(` multiple`);
    expect(inputHtml).not.toContain(`data-phx-update="ignore"`);

    const previewHtml = LiveImgPreview({ entry: config.entries[0], width: 64 }).toString();
    expect(previewHtml).toContain(`id="phx-preview-0"`);
    expect(previewHtml).toContain(`data-phx-upload-ref="phx-up-1"`);
    expect(previewHtml).toContain(`data-phx-entry-ref="0"`);
    expect(previewHtml).toContain(`data-phx-hook="Phoenix.LiveImgPreview"`);
    expect(previewHtml).toContain(`data-phx-update="ignore"`);
    expect(previewHtml).toContain(`width="64"`);
  });

  it("enforces signed lvu:* join tokens, binary chunk size limits, lvu:* phx_leave isolation, and temp cleanup", async () => {
    let capturedUploadRef = "";
    let consumedResults: Array<{ name: string; text: string; bytes: number }> = [];
    const progressCalls: Array<{ name: string; ref: string; progress: number }> = [];

    const lv = createLiveView<
      { count: number },
      { type: "save" } | { type: "ping" } | { type: "cancel"; ref: string }
    >({
      mount: async (socket) => {
        socket.assign({ count: 0 });
        await socket.allowUpload("doc", {
          accept: [".txt"],
          max_entries: 2,
          max_file_size: 32,
          chunk_size: 10,
          auto_upload: true,
          progress: (name, entry) => {
            progressCalls.push({ name, ref: entry.ref, progress: entry.progress });
          },
        });
      },
      handleEvent: async (event, socket) => {
        if (event.type === "save") {
          consumedResults = await socket.consumeUploadedEntries("doc", async (meta, entry) => {
            const bytes = await meta.readBytes();
            const text = await meta.readText();
            return { name: entry.name, text, bytes: bytes.byteLength };
          });
        } else if (event.type === "ping") {
          socket.assign({ count: socket.context.count + 1 });
        } else if (event.type === "cancel") {
          await socket.cancelUpload("doc", event.ref);
        }
      },
      render: (ctx, meta) => {
        capturedUploadRef = meta.uploads.doc.ref;
        return (
          <div data-count={ctx.count}>
            {LiveFileInput({ upload: meta.uploads.doc })}
            <span>{consumedResults.map((r) => `${r.name}:${r.bytes}`).join(",")}</span>
          </div>
        );
      },
    });

    const memFs = new MemoryFileSystemAdaptor({ maxTotalBytes: 1024 });
    const { handler, send, topic } = await joinLiveView(lv, memFs);
    expect(capturedUploadRef).toMatch(/^phx-/);

    // 1. Preflight allow_upload with 1 valid entry and 1 invalid entry
    await handler.handleMsg([
      "1",
      "2",
      topic,
      "allow_upload",
      {
        ref: capturedUploadRef,
        entries: [
          { ref: "0", name: "hello.txt", type: "text/plain", size: 12, last_modified: 100 },
          { ref: "1", name: "bad.exe", type: "application/octet-stream", size: 5, last_modified: 101 },
        ],
      },
    ]);

    const preflightReply = parseSent(send).at(-1)!;
    expect(preflightReply[3]).toBe("phx_reply");
    expect(preflightReply[4].status).toBe("ok");
    expect(preflightReply[4].response.ref).toBe(capturedUploadRef);
    expect(preflightReply[4].response.config).toEqual({
      chunk_size: 10,
      chunk_timeout: 10_000,
      max_entries: 2,
      max_file_size: 32,
    });
    expect(typeof preflightReply[4].response.entries["0"]).toBe("string");
    expect(preflightReply[4].response.entries.ref).toBeUndefined();
    expect(preflightReply[4].response.errors).toEqual({ "1": ["not_accepted"] });

    const validToken = preflightReply[4].response.entries["0"] as string;

    // 2. Tampered token rejected with invalid_token
    await handler.handleMsg(["2", "3", "lvu:0", "phx_join", { token: "tampered.jwt.token" }]);
    expect(parseSent(send).at(-1)![4]).toEqual({
      status: "error",
      response: { reason: "invalid_token" },
    });

    // 3. Replayed token on mismatched entry topic rejected with invalid_token
    await handler.handleMsg(["2", "4", "lvu:1", "phx_join", { token: validToken }]);
    expect(parseSent(send).at(-1)![4]).toEqual({
      status: "error",
      response: { reason: "invalid_token" },
    });

    // 4. Valid join on lvu:0 succeeds with empty ok response
    await handler.handleMsg(["2", "5", "lvu:0", "phx_join", { token: validToken }]);
    expect(parseSent(send).at(-1)![4]).toEqual({
      status: "ok",
      response: {},
    });

    // 5. Duplicate join rejected with already_registered
    await handler.handleMsg(["3", "6", "lvu:0", "phx_join", { token: validToken }]);
    expect(parseSent(send).at(-1)![4]).toEqual({
      status: "error",
      response: { reason: "already_registered" },
    });

    // 6. Send two binary chunks ("hello " + "world!") = 12 bytes
    const binarySerDe = new BinaryUploadSerDe();
    const sentBeforeChunks = send.mock.calls.length;
    const chunk1 = binarySerDe.serialize({
      joinRef: "2",
      msgRef: "7",
      topic: "lvu:0",
      event: "chunk",
      payload: Buffer.from("hello "),
    });
    await handler.handleMsg(Phx.parseBinary(chunk1));
    expect(send.mock.calls.length).toBe(sentBeforeChunks + 1); // Only 1 okReply, no legacy empty diff!
    expect(parseSent(send).at(-1)![4]).toEqual({ status: "ok", response: {} });

    const chunk2 = binarySerDe.serialize({
      joinRef: "2",
      msgRef: "8",
      topic: "lvu:0",
      event: "chunk",
      payload: Buffer.from("world!"),
    });
    await handler.handleMsg(Phx.parseBinary(chunk2));
    expect(memFs.fileCount).toBe(1);
    expect(memFs.size).toBe(12);

    // 7. Extra chunk exceeding entry size (12 bytes) rejected with file_size_limit_exceeded?
    // Test size limit enforcement on a fresh entry (done below), first finish progress + lvu:0 phx_leave
    await handler.handleMsg([
      "1",
      "9",
      topic,
      "progress",
      { ref: capturedUploadRef, entry_ref: "0", progress: 100, event: null },
    ]);
    expect(progressCalls).toEqual([{ name: "doc", ref: "0", progress: 100 }]);

    // 8. Leaving lvu:0 MUST NOT shut down parent lv:* LiveView and MUST NOT delete completed entry file!
    await handler.handleMsg(["2", "10", "lvu:0", "phx_leave", {}]);
    expect(parseSent(send).at(-1)![4]).toEqual({ status: "ok", response: {} });
    expect(memFs.fileCount).toBe(1);

    // Parent LiveView still responds to events after lvu:0 left!
    await handler.handleMsg([
      "1",
      "11",
      topic,
      "event",
      { type: "click", event: "ping", value: {} },
    ]);
    expect(parseSent(send).at(-1)![4].status).toBe("ok");

    // Cancel invalid entry 1, then consume completed entry 0
    await handler.handleMsg([
      "1",
      "12",
      topic,
      "event",
      { type: "click", event: "cancel", value: { ref: "1" } },
    ]);
    await handler.handleMsg([
      "1",
      "13",
      topic,
      "event",
      { type: "form", event: "save", value: `_csrf_token=${csrfToken}` },
    ]);
    expect(consumedResults).toEqual([{ name: "hello.txt", text: "hello world!", bytes: 12 }]);
    // Temp file deleted deterministically on consume!
    expect(memFs.fileCount).toBe(0);
    expect(memFs.size).toBe(0);
  });

  it("rejects oversized binary chunks with file_size_limit_exceeded and cleans up temp files on disconnect", async () => {
    let capturedUploadRef = "";
    const lv = createLiveView<{}>({
      mount: async (socket) => {
        await socket.allowUpload("doc", {
          accept: "any",
          max_entries: 2,
          max_file_size: 10,
          auto_upload: true,
        });
      },
      render: (_ctx, meta) => {
        capturedUploadRef = meta.uploads.doc.ref;
        return <div>{LiveFileInput({ upload: meta.uploads.doc })}</div>;
      },
    });

    const memFs = new MemoryFileSystemAdaptor();
    const { handler, send, topic } = await joinLiveView(lv, memFs);

    await handler.handleMsg([
      "1",
      "2",
      topic,
      "allow_upload",
      {
        ref: capturedUploadRef,
        entries: [
          { ref: "0", name: "a.bin", type: "application/octet-stream", size: 8, last_modified: 1 },
          { ref: "1", name: "b.bin", type: "application/octet-stream", size: 8, last_modified: 2 },
        ],
      },
    ]);
    const tokens = parseSent(send).at(-1)![4].response.entries;

    await handler.handleMsg(["2", "3", "lvu:0", "phx_join", { token: tokens["0"] }]);
    await handler.handleMsg(["3", "4", "lvu:1", "phx_join", { token: tokens["1"] }]);

    const binarySerDe = new BinaryUploadSerDe();
    // Write 6 bytes to entry 0, then 5 more bytes (total 11 > 8)
    await handler.handleMsg(
      Phx.parseBinary(
        binarySerDe.serialize({ joinRef: "2", msgRef: "5", topic: "lvu:0", event: "chunk", payload: Buffer.alloc(6, 1) })
      )
    );
    await handler.handleMsg(
      Phx.parseBinary(
        binarySerDe.serialize({ joinRef: "2", msgRef: "6", topic: "lvu:0", event: "chunk", payload: Buffer.alloc(5, 2) })
      )
    );
    expect(parseSent(send).at(-1)![4]).toEqual({
      status: "error",
      response: { reason: "file_size_limit_exceeded", limit: 8 },
    });
    expect(memFs.fileCount).toBe(0);

    // Write valid 4 bytes to entry 1 and disconnect lv:* without consuming -> temp file must be cleaned up!
    await handler.handleMsg(
      Phx.parseBinary(
        binarySerDe.serialize({ joinRef: "3", msgRef: "7", topic: "lvu:1", event: "chunk", payload: Buffer.alloc(4, 3) })
      )
    );
    expect(memFs.fileCount).toBe(1);

    await handler.handleMsg(["1", "8", topic, "phx_leave", {}]);
    expect(memFs.fileCount).toBe(0);
    expect(memFs.size).toBe(0);
  });

  it("supports external presigned uploader metadata and external_client_failure progress errors", async () => {
    let capturedUploadRef = "";
    let consumedExternal: Array<Record<string, unknown> | undefined> = [];
    let latestErrors: string[] = [];

    const lv = createLiveView<{}, { type: "save" }>({
      mount: async (socket) => {
        await socket.allowUpload("ext", {
          accept: [".txt"],
          max_entries: 2,
          auto_upload: true,
          external: (entry) => ({
            uploader: "OracleExternal",
            key: `ext/${entry.name}`,
          }),
        });
      },
      handleEvent: async (event, socket) => {
        if (event.type === "save") {
          consumedExternal = await socket.consumeUploadedEntries("ext", async (meta) => meta.externalMeta);
        }
      },
      render: (_ctx, meta) => {
        capturedUploadRef = meta.uploads.ext.ref;
        latestErrors = meta.uploads.ext.errors;
        return <div>{LiveFileInput({ upload: meta.uploads.ext })}</div>;
      },
    });

    const memFs = new MemoryFileSystemAdaptor();
    const { handler, send, topic } = await joinLiveView(lv, memFs);

    await handler.handleMsg([
      "1",
      "2",
      topic,
      "allow_upload",
      {
        ref: capturedUploadRef,
        entries: [
          { ref: "0", name: "cloud.txt", type: "text/plain", size: 10, last_modified: 1 },
          { ref: "1", name: "fail.txt", type: "text/plain", size: 10, last_modified: 2 },
        ],
      },
    ]);
    const preflight = parseSent(send).at(-1)![4].response;
    expect(preflight.entries["0"]).toEqual({ uploader: "OracleExternal", key: "ext/cloud.txt" });

    // Report external failure on entry 1
    await handler.handleMsg([
      "1",
      "3",
      topic,
      "progress",
      { ref: capturedUploadRef, entry_ref: "1", progress: { error: "s3_denied" }, event: null },
    ]);
    expect(latestErrors).toContain("external_client_failure");

    // Complete entry 0 and cancel entry 1 via progress/save flow
    await handler.handleMsg([
      "1",
      "4",
      topic,
      "progress",
      { ref: capturedUploadRef, entry_ref: "0", progress: 100, event: null },
    ]);
    await handler.handleMsg([
      "1",
      "5",
      topic,
      "progress",
      { ref: capturedUploadRef, entry_ref: "1", progress: 100, event: null },
    ]);
    await handler.handleMsg([
      "1",
      "6",
      topic,
      "event",
      { type: "form", event: "save", value: `_csrf_token=${csrfToken}` },
    ]);
    expect(consumedExternal[0]).toEqual({ uploader: "OracleExternal", key: "ext/cloud.txt" });
  });

  it("sanitizes NodeFileSystemAdaptor paths and cleans up chunk files after append", () => {
    const nodeFs = new NodeFileSystemAdaptor();
    const expectedDir = path.join(os.tmpdir(), "com.liveviewjs.files");
    const safePath = nodeFs.tempPath("../../etc/passwd?foo=bar");
    expect(path.dirname(safePath)).toBe(expectedDir);
    expect(path.basename(safePath)).not.toContain("..");
    expect(path.basename(safePath)).not.toContain("/");

    const dest = nodeFs.tempPath(`dest-${Date.now()}`);
    const chunk = nodeFs.tempPath(`chunk-${Date.now()}`);
    try {
      nodeFs.writeTempFile(chunk, Buffer.from("abc"));
      nodeFs.createOrAppendFile(dest, chunk);
      expect(fs.existsSync(chunk)).toBe(false); // chunk deleted after append
      expect(nodeFs.readTempFile(dest).toString("utf8")).toBe("abc");
      nodeFs.deleteTempFile(dest);
      expect(fs.existsSync(dest)).toBe(false);
    } finally {
      nodeFs.deleteTempFile(chunk);
      nodeFs.deleteTempFile(dest);
    }
  });

  it("enforces MemoryFileSystemAdaptor quota", () => {
    const memFs = new MemoryFileSystemAdaptor({ maxTotalBytes: 8 });
    const p1 = memFs.tempPath("a");
    const p2 = memFs.tempPath("b");
    memFs.writeTempFile(p1, new Uint8Array(6));
    expect(() => memFs.writeTempFile(p2, new Uint8Array(4))).toThrow(/quota exceeded/i);
    memFs.deleteTempFile(p1);
    expect(memFs.size).toBe(0);
    expect(memFs.fileCount).toBe(0);
  });
});
