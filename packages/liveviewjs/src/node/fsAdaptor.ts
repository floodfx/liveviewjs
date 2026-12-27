import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FileSystemAdaptor } from "../server";

export class NodeFileSystemAdaptor implements FileSystemAdaptor {
  tempPath(lastPathPart: string): string {
    // ensure the temp directory exists
    const tempDir = path.join(os.tmpdir(), "com.liveviewjs.files");
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir);
    }
    return path.join(tempDir, lastPathPart);
  }
  writeTempFile(dest: string, data: Buffer) {
    fs.writeFileSync(dest, data);
  }
  createOrAppendFile(dest: string, src: string) {
    fs.appendFileSync(dest, fs.readFileSync(src));
  }
}

/** @deprecated Use NodeFileSystemAdaptor */
export const NodeFileSystemAdatptor = NodeFileSystemAdaptor;
