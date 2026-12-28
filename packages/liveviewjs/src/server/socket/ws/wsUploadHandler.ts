import { nanoid } from "nanoid";
import { FileSystemAdaptor, SerDe } from "../../../server/adaptor";
import { LiveViewTemplate } from "../../../server/live";
import { Phx } from "../../../server/protocol/phx";
import { PhxReply } from "../../../server/protocol/reply";
import { UploadEntry, UploadErrorPair } from "../../../server/upload";
import { WsHandlerContext } from "./wsContext";
import { ComponentDiffFlush } from "./wsLiveComponents";

export interface UploadChannelState {
  uploadRef: string;
  entryRef: string;
  joinRef: string | null;
  joinMsgRef: string | null;
  uploadedBytes: number;
  maxBytes: number;
}

export interface SignedUploadTokenPayload {
  joinId: string;
  uploadRef: string;
  entryRef: string;
  cid: number | null;
}

export async function onJoinUpload(
  ctx: WsHandlerContext | undefined,
  msg: Phx.Msg<Phx.JoinUploadPayload>,
  serDe: SerDe
): Promise<PhxReply.Reply> {
  const topic = msg[Phx.MsgIdx.topic];
  const payload = msg[Phx.MsgIdx.payload];
  const topicEntryRef = topic.startsWith("lvu:") ? topic.slice(4) : "";

  if (!ctx || !payload || typeof payload.token !== "string" || payload.token.length === 0) {
    return PhxReply.errorReply(msg, { reason: "invalid_token" });
  }

  let decoded: Partial<SignedUploadTokenPayload>;
  try {
    decoded = (await serDe.deserialize(payload.token)) as Partial<SignedUploadTokenPayload>;
  } catch {
    return PhxReply.errorReply(msg, { reason: "invalid_token" });
  }

  if (
    decoded.joinId !== ctx.joinId ||
    typeof decoded.uploadRef !== "string" ||
    typeof decoded.entryRef !== "string" ||
    decoded.entryRef !== topicEntryRef
  ) {
    return PhxReply.errorReply(msg, { reason: "invalid_token" });
  }

  const config = ctx.findUploadConfig(decoded.uploadRef, decoded.cid)?.config;
  if (!config) {
    return PhxReply.errorReply(msg, { reason: "disallowed" });
  }

  const entry = config.entries.find((e) => e.ref === decoded.entryRef);
  if (!entry || !entry.valid || !entry.preflighted || entry.cancelled) {
    return PhxReply.errorReply(msg, { reason: "disallowed" });
  }

  if (ctx.uploadChannels.has(topic)) {
    return PhxReply.errorReply(msg, { reason: "already_registered" });
  }

  ctx.uploadChannels.set(topic, {
    uploadRef: config.ref,
    entryRef: entry.ref,
    joinRef: msg[Phx.MsgIdx.joinRef],
    joinMsgRef: msg[Phx.MsgIdx.msgRef],
    uploadedBytes: 0,
    maxBytes: Math.min(entry.size, config.max_file_size),
  });

  return PhxReply.okReply(msg, {});
}

export async function onUploadBinary(
  ctx: WsHandlerContext | undefined,
  msg: Phx.Msg<Uint8Array | Buffer>,
  fileSystem: FileSystemAdaptor
): Promise<PhxReply.Reply[]> {
  const [joinRef, msgRef, topic, event, payload] = msg;
  const replyMsg: Phx.Msg = [joinRef, msgRef, topic, event, {}];

  if (!ctx) {
    return [PhxReply.errorReply(replyMsg, { reason: "disallowed" })];
  }

  const channel = ctx.uploadChannels.get(topic);
  if (!channel) {
    return [PhxReply.errorReply(replyMsg, { reason: "disallowed" })];
  }

  const config = ctx.findUploadConfig(channel.uploadRef)?.config;
  const entry = config?.entries.find((e) => e.ref === channel.entryRef);
  if (!config || !entry || entry.cancelled) {
    ctx.uploadChannels.delete(topic);
    return [PhxReply.errorReply(replyMsg, { reason: "disallowed" })];
  }

  const chunkSize = payload.byteLength;
  if (channel.uploadedBytes + chunkSize > channel.maxBytes) {
    const existingTemp = entry.getTempFile();
    if (existingTemp) {
      await fileSystem.deleteTempFile?.(existingTemp);
    }
    config.markEntryError(entry.ref, "too_large");
    ctx.uploadChannels.delete(topic);
    return [
      PhxReply.errorReply(replyMsg, {
        reason: "file_size_limit_exceeded",
        limit: channel.maxBytes,
      }),
    ];
  }

  const chunkTempFilePath = fileSystem.tempPath(nanoid());
  await fileSystem.writeTempFile(chunkTempFilePath, payload);

  const entryTempFilePath = entry.getTempFile() || fileSystem.tempPath(entry.uuid);
  try {
    await fileSystem.createOrAppendFile(entryTempFilePath, chunkTempFilePath);
  } catch (err) {
    await fileSystem.deleteTempFile?.(chunkTempFilePath);
    throw err;
  }
  entry.setTempFile(entryTempFilePath);
  channel.uploadedBytes += chunkSize;

  return [PhxReply.okReply(replyMsg, {})];
}

export async function onProgressUpload(
  ctx: WsHandlerContext,
  payload: Phx.ProgressUploadPayload
): Promise<LiveViewTemplate | ComponentDiffFlush> {
  const { ref, entry_ref, progress, cid } = payload;

  const found = ctx.findUploadConfig(ref, cid);
  const uploadConfig = found?.config;
  if (uploadConfig) {
    const entry = uploadConfig.entries.find((e) => e.ref === entry_ref);
    if (entry) {
      if (typeof progress === "number") {
        entry.updateProgress(progress);
      } else if (progress && typeof progress === "object" && typeof progress.error === "string") {
        uploadConfig.markEntryError(entry.ref, "external_client_failure");
      }
      if (uploadConfig.progress) {
        await uploadConfig.progress(uploadConfig.name, entry, ctx.socket);
      }
    }
    if (found?.cid !== undefined) {
      return await ctx.components.renderComponentDiff(found.cid);
    }
    ctx.uploadConfigs[uploadConfig.name] = uploadConfig;
  } else {
    // istanbul ignore next
    console.error("Received progress upload but could not find upload config for ref", ref);
  }

  return await ctx.liveView.render(ctx.socket.context, ctx.newMeta());
}

export type AllowUploadEntries = { [key: string]: unknown };
export type AllowUploadResult =
  | {
      kind: "ok";
      ref: string;
      configMeta: {
        chunk_size: number;
        chunk_timeout: number;
        max_entries: number;
        max_file_size: number;
      };
      entries: AllowUploadEntries;
      errors: Record<string, string[]>;
      view: LiveViewTemplate | ComponentDiffFlush;
    }
  | {
      kind: "error";
      ref: string;
      error: UploadErrorPair[];
      view: LiveViewTemplate | ComponentDiffFlush;
    };

export async function onAllowUpload(
  ctx: WsHandlerContext,
  payload: Phx.AllowUploadPayload,
  serDe: SerDe,
  onReplacedEntries?: (entries: UploadEntry[]) => Promise<void>
): Promise<AllowUploadResult> {
  const { ref, entries: incomingEntries, cid } = payload;

  ctx.activeUploadRef = ref;
  const found = ctx.findUploadConfig(ref, cid);
  const uc = found?.config;
  if (!uc) {
    // istanbul ignore next
    throw Error(`Could not find upload config for ref ${ref}`);
  }

  const renderTarget = async (): Promise<LiveViewTemplate | ComponentDiffFlush> => {
    if (found?.cid !== undefined) {
      return await ctx.components.renderComponentDiff(found.cid);
    }
    return await ctx.liveView.render(ctx.socket.context, ctx.newMeta());
  };

  const { replaced } = uc.putEntries(incomingEntries);
  if (replaced.length > 0 && onReplacedEntries) {
    await onReplacedEntries(replaced);
  }

  if (!uc.auto_upload && uc.errorPairs.length > 0) {
    const view = await renderTarget();
    return {
      kind: "error",
      ref: uc.ref,
      error: uc.errorPairs,
      view,
    };
  }

  const incomingRefSet = new Set(incomingEntries.map((e) => e.ref));
  const refsToPreflight: string[] = [];
  for (let i = 0; i < uc.entries.length; i++) {
    const entry = uc.entries[i];
    if (i < uc.max_entries && incomingRefSet.has(entry.ref) && !entry.preflighted) {
      refsToPreflight.push(entry.ref);
    }
  }

  const preflightedEntries = uc.markPreflighted(refsToPreflight);
  const replyEntries: AllowUploadEntries = {};
  const replyErrors: Record<string, string[]> = {};

  for (const entry of preflightedEntries) {
    if (!entry.valid) {
      replyErrors[entry.ref] = [...entry.errors];
      continue;
    }
    if (uc.external) {
      const meta = await uc.external(entry, ctx.socket);
      if (!meta || typeof meta !== "object" || typeof meta.uploader !== "string" || meta.uploader.length === 0) {
        throw new Error(`External upload callback for "${uc.name}" must return { uploader: string, ... }`);
      }
      uc.setEntryMeta(entry.ref, meta);
      replyEntries[entry.ref] = meta;
    } else {
      const tokenPayload: SignedUploadTokenPayload = {
        joinId: ctx.joinId,
        uploadRef: uc.ref,
        entryRef: entry.ref,
        cid: found.cid ?? cid ?? null,
      };
      replyEntries[entry.ref] = await serDe.serialize(tokenPayload);
    }
  }

  const view = await renderTarget();
  return {
    kind: "ok",
    ref: uc.ref,
    configMeta: uc.getClientConfigMeta(),
    entries: replyEntries,
    errors: replyErrors,
    view,
  };
}
