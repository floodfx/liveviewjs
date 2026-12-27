import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FileSystemAdaptor } from "../server";

export class NodeFileSystemAdaptor implements FileSystemAdaptor {
  tempPath(lastPathPart: string): string {
    // ensure the temp directory exists
    const tempDir = path.join(os.tmpdir(), "com.liveviewjs.files");
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    const base = path.basename(String(lastPathPart));
    const sanitized = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+$/, "_") || "_";
    return path.join(tempDir, sanitized);
  }

  writeTempFile(dest: string, data: Uint8Array | Buffer): void {
    fs.writeFileSync(dest, data);
  }

  createOrAppendFile(dest: string, src: string): void {
    fs.appendFileSync(dest, fs.readFileSync(src));
    if (src !== dest && fs.existsSync(src)) {
      fs.rmSync(src, { force: true });
    }
  }

  readTempFile(filePath: string): Buffer {
    return fs.readFileSync(filePath);
  }

  deleteTempFile(filePath: string): void {
    if (fs.existsSync(filePath)) {
      fs.rmSync(filePath, { force: true });
    }
  }
}

/** @deprecated Use NodeFileSystemAdaptor */
export const NodeFileSystemAdatptor = NodeFileSystemAdaptor;
