import { nanoid } from "nanoid";
import type { UploadConfig } from "./uploadConfig";
import { mime } from "../mime";
import { AllowUploadEntry, PhxEventUpload } from "../socket/types";

export type UploadEntryInput = PhxEventUpload | AllowUploadEntry;

function extractExtension(filename: string): string {
  const base = String(filename || "").split(/[\\/]/).pop() ?? "";
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx <= 0) {
    return "";
  }
  return base.slice(dotIdx).toLowerCase();
}

/**
 * UploadEntry represents a file and related metadata selected for upload
 */
export interface UploadEntry {
  /**
   * Whether the file selection has been cancelled. Defaults to false.
   */
  cancelled: boolean;
  /**
   * The timestamp when the file was last modified from the client's file system
   */
  last_modified: number;
  /**
   * The name of the file from the client's file system
   */
  name: string;
  /**
   * The size of the file in bytes from the client's file system
   */
  size: number;
  /**
   * The mime type of the file from the client's file system
   */
  type: string;
  /**
   * True if the file has been uploaded. Defaults to false.
   */
  done: boolean;
  /**
   * True if the file has been preflighted. Defaults to false.
   */
  preflighted: boolean;
  /**
   * The integer percentage of the file that has been uploaded. Defaults to 0.
   */
  progress: number;
  /**
   * The unique instance ref of the upload entry
   */
  ref: string;
  /**
   * The unique instance ref of the upload config to which this entry belongs
   */
  upload_ref: string;
  /**
   * A uuid for the file
   */
  uuid: string;
  /**
   * True if there are no errors with the file. Defaults to true.
   */
  valid: boolean;
  /**
   * Errors that have occurred during selection or upload (Phoenix 1.2.18 error codes).
   */
  errors: string[];
}

/**
 * UploadEntry represents a file and related metadata selected for upload
 */
export class UploadEntry {
  #config: UploadConfig; // the parent upload config
  #tempFile?: string; // the temp file location where the file is stored
  #externalMeta?: Record<string, unknown>; // metadata returned from `external` presigned uploader

  constructor(upload: UploadEntryInput, config: UploadConfig) {
    this.cancelled = false;
    this.last_modified = upload.last_modified;
    this.name = upload.name;
    this.size = upload.size;
    this.type = upload.type;
    this.done = false;
    this.preflighted = false;
    this.progress = 0;
    this.ref = upload.ref;
    this.upload_ref = config.ref;
    this.uuid = nanoid();
    this.errors = [];
    this.valid = true;
    this.#config = config;
    this.validate();
  }

  /**
   * Takes in a progress percentage and updates the entry accordingly
   */
  updateProgress(progress: number): void {
    if (progress < 0) {
      progress = 0;
    }
    if (progress > 100) {
      progress = 100;
    }
    this.progress = progress;
    this.preflighted = this.preflighted || progress > 0;
    this.done = progress === 100;
  }

  /**
   * Adds an error code to this entry and marks it invalid.
   */
  addError(code: string): void {
    if (!this.errors.includes(code)) {
      this.errors.push(code);
    }
    this.valid = false;
  }

  /**
   * Validates the file against the upload config using Phoenix 1.2.18 error codes.
   */
  validate(): void {
    this.errors = [];

    // validate file size
    if (this.size > this.#config.max_file_size) {
      this.errors.push("too_large");
    }

    // validate mime type / file extension is allowed
    const accept = this.#config.accept;
    if (accept !== "any" && Array.isArray(accept) && accept.length > 0) {
      const entryType = (this.type || "").trim().toLowerCase();
      const entryExt = extractExtension(this.name);
      let allowed = false;
      for (let i = 0; i < accept.length; i++) {
        const acceptItem = accept[i].trim().toLowerCase();
        if (!acceptItem) continue;
        if (acceptItem === "*/*") {
          allowed = true;
          break;
        }
        if (acceptItem.endsWith("/*")) {
          const prefix = acceptItem.slice(0, -1); // e.g. "image/"
          if (entryType.startsWith(prefix)) {
            allowed = true;
            break;
          }
        } else if (acceptItem.startsWith(".")) {
          if (entryExt === acceptItem) {
            allowed = true;
            break;
          }
          const mimeTypes = mime.lookupMimeType(acceptItem.slice(1));
          if (entryType && mimeTypes.some((m) => m.toLowerCase() === entryType)) {
            allowed = true;
            break;
          }
        } else if (entryType === acceptItem) {
          allowed = true;
          break;
        }
      }
      if (!allowed) {
        this.errors.push("not_accepted");
      }
    }
    this.valid = this.errors.length === 0;
  }

  /**
   * Sets the temp file path for the entry, used internally
   */
  setTempFile(tempFilePath: string): void {
    this.#tempFile = tempFilePath;
  }

  /**
   * Gets the temp file path for the entry, used internally
   */
  getTempFile(): string {
    return this.#tempFile ?? "";
  }

  /**
   * Sets external uploader metadata returned by `options.external`.
   */
  setExternalMeta(meta: Record<string, unknown>): void {
    this.#externalMeta = meta;
  }

  /**
   * Gets external uploader metadata returned by `options.external`.
   */
  getExternalMeta(): Record<string, unknown> | undefined {
    return this.#externalMeta;
  }
}
