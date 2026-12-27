/**
 * Abstracts some simple file system operations across Node, Bun, and Web/edge runtimes.
 */
export interface FileSystemAdaptor {
  /**
   * Get a temporary file path from the OS (or virtual store) with the lastPathPart as the file name.
   */
  tempPath: (lastPathPart: string) => string;
  /**
   * Writes the data to the given destination path.
   */
  writeTempFile: (dest: string, data: Uint8Array | Buffer) => void | Promise<void>;
  /**
   * Creates and/or appends data from src to dest.
   */
  createOrAppendFile: (dest: string, src: string) => void | Promise<void>;
  /**
   * Reads the contents of a temporary file as raw bytes.
   */
  readTempFile?: (filePath: string) => Uint8Array | Buffer | Promise<Uint8Array | Buffer>;
  /**
   * Deletes a temporary file if it exists.
   */
  deleteTempFile?: (filePath: string) => void | Promise<void>;
}

export interface MemoryFileSystemAdaptorOptions {
  /**
   * Maximum total bytes retained across all temporary upload buffers.
   * Defaults to 64 MiB.
   */
  maxTotalBytes?: number;
}

const DEFAULT_MAX_MEMORY_BYTES = 64 * 1024 * 1024;

function sanitizeTempName(lastPathPart: string): string {
  const base = String(lastPathPart).split(/[\\/]/).pop() ?? "";
  const sanitized = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+$/, "_");
  return sanitized.length > 0 ? sanitized : "_";
}

function toOwnedBytes(data: Uint8Array | Buffer): Uint8Array {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy;
}

/**
 * Runtime-neutral in-memory FileSystemAdaptor suitable for Cloudflare Workers (`workerd`),
 * Bun, Node, and tests without touching OS disk storage.
 */
export class MemoryFileSystemAdaptor implements FileSystemAdaptor {
  #files = new Map<string, Uint8Array>();
  #totalBytes = 0;
  #maxTotalBytes: number;

  constructor(options?: MemoryFileSystemAdaptorOptions) {
    this.#maxTotalBytes = options?.maxTotalBytes ?? DEFAULT_MAX_MEMORY_BYTES;
  }

  get size(): number {
    return this.#totalBytes;
  }

  get fileCount(): number {
    return this.#files.size;
  }

  tempPath(lastPathPart: string): string {
    return `mem://com.liveviewjs.files/${sanitizeTempName(lastPathPart)}`;
  }

  writeTempFile(dest: string, data: Uint8Array | Buffer): void {
    const bytes = toOwnedBytes(data);
    const existing = this.#files.get(dest);
    const delta = bytes.byteLength - (existing?.byteLength ?? 0);
    if (this.#totalBytes + delta > this.#maxTotalBytes) {
      throw new Error(
        `MemoryFileSystemAdaptor quota exceeded (${this.#totalBytes + delta} > ${this.#maxTotalBytes} bytes)`
      );
    }
    this.#files.set(dest, bytes);
    this.#totalBytes += delta;
  }

  createOrAppendFile(dest: string, src: string): void {
    const srcBytes = this.#files.get(src);
    if (!srcBytes) {
      throw new Error(`Temporary chunk file not found: ${src}`);
    }
    if (dest === src) {
      return;
    }
    const existing = this.#files.get(dest);
    const existingLen = existing?.byteLength ?? 0;
    const combined = new Uint8Array(existingLen + srcBytes.byteLength);
    if (existing) {
      combined.set(existing, 0);
    }
    combined.set(srcBytes, existingLen);
    this.#files.set(dest, combined);
    // Remove temporary chunk entry after appending so totalBytes stays exact.
    this.#files.delete(src);
  }

  readTempFile(filePath: string): Uint8Array {
    const bytes = this.#files.get(filePath);
    if (!bytes) {
      throw new Error(`Temporary file not found: ${filePath}`);
    }
    return toOwnedBytes(bytes);
  }

  deleteTempFile(filePath: string): void {
    const existing = this.#files.get(filePath);
    if (existing) {
      this.#totalBytes -= existing.byteLength;
      this.#files.delete(filePath);
    }
  }

  clear(): void {
    this.#files.clear();
    this.#totalBytes = 0;
  }
}
