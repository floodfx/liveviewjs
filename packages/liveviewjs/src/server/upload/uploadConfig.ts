import { nanoid } from "nanoid";
import type { LiveViewSocket } from "../socket/liveSocket";
import { UploadEntry, UploadEntryInput } from "./uploadEntry";

/**
 * Standardized Phoenix 1.2.18 upload error codes.
 */
export type UploadErrorCode =
  | "too_large"
  | "too_many_files"
  | "not_accepted"
  | "external_client_failure"
  | "writer_error";

/**
 * Phoenix-style `[ref, reason]` upload error tuple.
 * Config-level errors (e.g. `too_many_files`) use `config.ref`;
 * entry-level errors use `entry.ref`.
 */
export type UploadErrorPair = [ref: string, reason: UploadErrorCode | string];

/**
 * Metadata returned from an `external` presigned uploader callback.
 */
export type ExternalUploadMeta = {
  uploader: string;
  [key: string]: unknown;
};

/**
 * UploadConfig contains configuration and entry related details for uploading files.
 */
export interface UploadConfig {
  /**
   * The name of the upload config to be used in the `allowUpload` and `uploadedEntries` methods.
   * should be unique per LiveView.
   */
  name: string;
  /**
   * "accept" contains the unique file type specifiers that can be uploaded, or `"any"`.
   * See https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/file#unique_file_type_specifiers
   */
  accept: string[] | "any";
  /**
   * the maximum number of files that can be uploaded at once. Defaults to 1.
   */
  max_entries: number;
  /**
   * the maximum size of each file in bytes. Defaults to 10MB.
   */
  max_file_size: number;
  /**
   * Whether to upload the selected files automatically when the user selects them.
   * Defaults to false.
   */
  auto_upload: boolean;
  /**
   * The size of each chunk in bytes. Defaults to 64kb.
   */
  chunk_size: number;
  /**
   * Timeout in milliseconds for each chunk upload. Defaults to 10_000.
   */
  chunk_timeout: number;
  /**
   * The files selected for upload.
   */
  entries: UploadEntry[];
  /**
   * The unique instance ref of the upload config
   */
  ref: string;
  /**
   * Flat list of upload error codes (Phoenix 1.2.18 codes).
   */
  errors: string[];
  /**
   * Structured `[ref, reason]` error pairs matching Phoenix `UploadConfig.errors`.
   */
  errorPairs: UploadErrorPair[];
  /**
   * Optional progress callback invoked on client `progress` messages.
   */
  progress?: (name: string, entry: UploadEntry, socket: LiveViewSocket<any, any>) => void | Promise<void>;
  /**
   * Optional external presigned uploader callback invoked during `allow_upload` preflight.
   */
  external?: (
    entry: UploadEntry,
    socket: LiveViewSocket<any, any>
  ) => Promise<ExternalUploadMeta> | ExternalUploadMeta;
}

/**
 * Options for creating a new upload config.
 * Supports both snake_case (Phoenix style) and camelCase aliases.
 */
export type UploadConfigOptions = {
  /**
   * Unique file type specifiers (extensions like `.txt` or MIME types like `image/*`),
   * or `"any"` / `[]` to allow all file types.
   */
  accept?: string[] | "any";
  /**
   * The maximum number of files that can be uploaded at once. Defaults to 1.
   */
  max_entries?: number;
  maxEntries?: number;
  /**
   * The maximum size of each file in bytes. Defaults to 10MB.
   */
  max_file_size?: number;
  maxFileSize?: number;
  /**
   * Whether to upload the selected files automatically when the user selects them.
   * Defaults to false.
   */
  auto_upload?: boolean;
  autoUpload?: boolean;
  /**
   * The size of each chunk in bytes. Defaults to 64kb.
   */
  chunk_size?: number;
  chunkSize?: number;
  /**
   * Timeout in milliseconds for each uploaded chunk. Defaults to 10_000.
   */
  chunk_timeout?: number;
  chunkTimeout?: number;
  /**
   * Optional callback invoked whenever upload progress updates for an entry.
   */
  progress?: (name: string, entry: UploadEntry, socket: LiveViewSocket<any, any>) => void | Promise<void>;
  /**
   * Optional external uploader callback returning `{ uploader: string, ...meta }`.
   */
  external?: (
    entry: UploadEntry,
    socket: LiveViewSocket<any, any>
  ) => Promise<ExternalUploadMeta> | ExternalUploadMeta;
};

/**
 * UploadConfig contains configuration and entry related details for uploading files.
 */
export class UploadConfig implements UploadConfig {
  constructor(name: string, options?: UploadConfigOptions) {
    this.name = name;
    this.accept = options?.accept ?? [];
    this.max_entries = options?.max_entries ?? options?.maxEntries ?? 1;
    this.max_file_size = options?.max_file_size ?? options?.maxFileSize ?? 10 * 1024 * 1024; // 10MB
    this.auto_upload = options?.auto_upload ?? options?.autoUpload ?? false;
    this.chunk_size = options?.chunk_size ?? options?.chunkSize ?? 64_000; // 64kb (Phoenix default)
    this.chunk_timeout = options?.chunk_timeout ?? options?.chunkTimeout ?? 10_000;
    this.progress = options?.progress;
    this.external = options?.external;
    this.entries = [];
    this.ref = `phx-${nanoid()}`;
    this.errors = [];
    this.errorPairs = [];
  }

  /**
   * Returns the client-facing config metadata sent in `allow_upload` preflight replies.
   */
  getClientConfigMeta(): {
    chunk_size: number;
    chunk_timeout: number;
    max_entries: number;
    max_file_size: number;
  } {
    return {
      chunk_size: this.chunk_size,
      chunk_timeout: this.chunk_timeout,
      max_entries: this.max_entries,
      max_file_size: this.max_file_size,
    };
  }

  /**
   * Set the entries for the config directly (replacing existing entries).
   */
  setEntries(entries: UploadEntry[]): void {
    this.entries = [...entries];
    this.validate();
  }

  /**
   * Incrementally merges newly selected client entries into the config matching Phoenix 1.2.18:
   * - If `max_entries === 1` and a single unseen entry arrives, replaces the previous sole entry.
   * - Otherwise preserves existing registered entries by `ref` (without resetting `progress`,
   *   `done`, `preflighted`, or `tempFile`) and appends new entries.
   * Returns any replaced entries so callers can clean up temporary files.
   */
  putEntries(clientEntries: UploadEntryInput[]): { replaced: UploadEntry[] } {
    const replaced: UploadEntry[] = [];
    if (!Array.isArray(clientEntries) || clientEntries.length === 0) {
      this.validate();
      return { replaced };
    }

    // Phoenix `maybe_replace_sole_entry`: when max_entries === 1 and 1 new unseen entry arrives
    if (this.max_entries === 1 && clientEntries.length === 1) {
      const incoming = clientEntries[0];
      const alreadyExists = this.entries.some((e) => e.ref === incoming.ref);
      if (!alreadyExists) {
        if (this.entries.length > 0) {
          for (const prev of this.entries) {
            prev.cancelled = true;
            replaced.push(prev);
          }
        }
        this.entries = [new UploadEntry(incoming, this)];
        this.validate();
        return { replaced };
      }
    }

    const existingRefs = new Set(this.entries.map((e) => e.ref));
    for (const incoming of clientEntries) {
      if (!existingRefs.has(incoming.ref)) {
        this.entries.push(new UploadEntry(incoming, this));
        existingRefs.add(incoming.ref);
      }
    }

    this.validate();
    return { replaced };
  }

  /**
   * Marks the specified entry refs as preflighted (matching Phoenix `UploadConfig.mark_preflighted`)
   * and returns those entries.
   */
  markPreflighted(refs: string[]): UploadEntry[] {
    const refSet = new Set(refs);
    const marked: UploadEntry[] = [];
    for (const entry of this.entries) {
      if (refSet.has(entry.ref)) {
        entry.preflighted = true;
        marked.push(entry);
      }
    }
    return marked;
  }

  /**
   * Records external uploader metadata on the matching entry.
   */
  setEntryMeta(entryRef: string, meta: ExternalUploadMeta): void {
    const entry = this.entries.find((e) => e.ref === entryRef);
    if (entry) {
      entry.setExternalMeta(meta);
    }
  }

  /**
   * Records a runtime error code on a specific entry and revalidates error pairs.
   */
  markEntryError(entryRef: string, code: UploadErrorCode | string): void {
    const entry = this.entries.find((e) => e.ref === entryRef);
    if (entry) {
      entry.addError(code);
    }
    this.validate();
  }

  /**
   * Remove an entry from the config and revalidate errors.
   * Returns the removed entry if found.
   */
  removeEntry(ref: string): UploadEntry | undefined {
    const entryIndex = this.entries.findIndex((entry) => entry.ref === ref);
    let removed: UploadEntry | undefined;
    if (entryIndex > -1) {
      [removed] = this.entries.splice(entryIndex, 1);
      removed.cancelled = true;
    }
    this.validate();
    return removed;
  }

  /**
   * Returns all current entries and removes them from the config.
   */
  consumeEntries(): UploadEntry[] {
    const entries = [...this.entries];
    this.entries = [];
    this.validate();
    return entries;
  }

  /**
   * Checks if the entries are valid w.r.t. max_entries, max_file_size, and accept rules.
   */
  validate(): void {
    const pairs: UploadErrorPair[] = [];
    if (this.entries.length > this.max_entries) {
      pairs.push([this.ref, "too_many_files"]);
    }
    for (const entry of this.entries) {
      if (!entry.valid || entry.errors.length > 0) {
        for (const err of entry.errors) {
          pairs.push([entry.ref, err]);
        }
      }
    }
    this.errorPairs = pairs;
    this.errors = pairs.map(([, reason]) => reason);
  }
}

/**
 * Returns upload error codes for either the upload config as a whole (when `entry` is omitted,
 * e.g. `["too_many_files"]`) or for a specific `UploadEntry` (e.g. `["too_large", "not_accepted"]`).
 * Matches Phoenix `Phoenix.Component.upload_errors/1,2`.
 */
export function uploadErrors(config: UploadConfig, entry?: UploadEntry): string[] {
  const targetRef = entry ? entry.ref : config.ref;
  return config.errorPairs.filter(([ref]) => ref === targetRef).map(([, reason]) => reason);
}

/**
 * Translates a standardized Phoenix 1.2.18 upload error code into a human-readable message.
 */
export function uploadErrorToString(code: string): string {
  switch (code) {
    case "too_large":
      return "Too large";
    case "too_many_files":
      return "Too many files";
    case "not_accepted":
      return "Not allowed";
    case "external_client_failure":
      return "External upload failed";
    case "writer_error":
      return "Upload write failed";
    default:
      return code;
  }
}
