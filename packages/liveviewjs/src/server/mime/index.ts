import mimeDb from "mime-db";

/*
 * Cross-platform offline MIME type lookup backed by static mime-db data.
 */
export type MimeSource = "apache" | "iana" | "nginx";

interface MimeEntry {
  /**
   * Where the mime type is defined. If not set, it's probably a custom media type.
   */
  source?: string;
  /**
   * Known extensions associated with this mime type
   */
  extensions?: readonly string[];
  /**
   * Whether a file of this type can be gzipped.
   */
  compressible?: boolean;
  /**
   * The default charset associated with this type, if any.
   */
  charset?: string;
}

interface MimeDB {
  [key: string]: MimeEntry;
}

const BUILTIN_MIME_DB: MimeDB = {
  "application/javascript": { source: "iana", extensions: ["js", "mjs"], compressible: true, charset: "UTF-8" },
  "application/json": { source: "iana", extensions: ["json", "map"], compressible: true, charset: "UTF-8" },
  "application/octet-stream": {
    source: "iana",
    extensions: [
      "bin",
      "dms",
      "lrf",
      "mar",
      "so",
      "dist",
      "pkg",
      "bpk",
      "dump",
      "elc",
      "deploy",
      "exe",
      "dll",
      "deb",
      "dmg",
      "iso",
      "img",
      "msi",
      "msp",
      "msm",
      "buffer",
    ],
    compressible: false,
  },
  "application/pdf": { source: "iana", extensions: ["pdf"], compressible: false },
  "application/wasm": { source: "iana", extensions: ["wasm"], compressible: true },
  "application/xml": { source: "iana", extensions: ["xml", "xsl", "xsd", "rng"], compressible: true, charset: "UTF-8" },
  "application/zip": { source: "iana", extensions: ["zip"], compressible: false },
  "audio/mpeg": { source: "iana", extensions: ["mpga", "mp2", "mp2a", "mp3", "m2a", "m3a"], compressible: false },
  "audio/ogg": { source: "iana", extensions: ["oga", "ogg", "spx", "opus"], compressible: false },
  "audio/wav": { source: "iana", extensions: ["wav"], compressible: false },
  "audio/webm": { source: "iana", extensions: ["weba"], compressible: false },
  "font/woff": { source: "iana", extensions: ["woff"], compressible: false },
  "font/woff2": { source: "iana", extensions: ["woff2"], compressible: false },
  "image/avif": { source: "iana", extensions: ["avif"], compressible: false },
  "image/gif": { source: "iana", extensions: ["gif"], compressible: false },
  "image/jpeg": { source: "iana", extensions: ["jpeg", "jpg", "jpe"], compressible: false },
  "image/png": { source: "iana", extensions: ["png"], compressible: false },
  "image/svg+xml": { source: "iana", extensions: ["svg", "svgz"], compressible: true },
  "image/webp": { source: "iana", extensions: ["webp"], compressible: false },
  "image/x-icon": { source: "iana", extensions: ["ico"], compressible: true },
  "text/css": { source: "iana", extensions: ["css"], compressible: true, charset: "UTF-8" },
  "text/csv": { source: "iana", extensions: ["csv"], compressible: true, charset: "UTF-8" },
  "text/html": { source: "iana", extensions: ["html", "htm", "shtml"], compressible: true, charset: "UTF-8" },
  "text/javascript": { source: "iana", extensions: ["js", "mjs"], compressible: true, charset: "UTF-8" },
  "text/markdown": { source: "iana", extensions: ["md", "markdown"], compressible: true, charset: "UTF-8" },
  "text/plain": {
    source: "iana",
    extensions: ["txt", "text", "conf", "def", "list", "log", "in", "ini"],
    compressible: true,
    charset: "UTF-8",
  },
  "video/mp4": { source: "iana", extensions: ["mp4", "mp4v", "mpg4"], compressible: false },
  "video/ogg": { source: "iana", extensions: ["ogv"], compressible: false },
  "video/webm": { source: "iana", extensions: ["webm"], compressible: false },
};

/**
 * A class for looking up mime type extensions built on top of the offline mime-db package.
 */
class Mime {
  db: MimeDB;
  extensions: { [key: string]: string[] } = {};
  #loaded: boolean = true;

  constructor() {
    this.db = { ...BUILTIN_MIME_DB, ...(mimeDb as MimeDB) };
    this.#rebuildExtensions();
    this.#loaded = true;
  }

  #rebuildExtensions() {
    const next: { [key: string]: string[] } = {};
    Object.keys(this.db).forEach((mimeType) => {
      const exts = this.lookupExtensions(mimeType);
      exts.forEach((ext) => {
        if (!next[ext]) {
          next[ext] = [];
        }
        if (!next[ext].includes(mimeType)) {
          next[ext].push(mimeType);
        }
      });
    });
    this.extensions = next;
  }

  /**
   * Given a mime type, return the string[] of extensions associated with it.
   * @param mimeType the string mime type to lookup
   * @returns the string[] of extensions associated with the mime type or an empty array if none are found.
   */
  lookupExtensions(mimeType: string): string[] {
    const exts = this.db[mimeType]?.extensions;
    return exts ? [...exts] : [];
  }

  /**
   * Given an extension (without the leading dot), return the string[] of mime types associated with it.
   * @param ext the extension (without leading dot) to lookup
   * @returns the string[] of mime types associated with the extension or an empty array if none are found.
   */
  lookupMimeType(ext: string): string[] {
    return this.extensions[ext] || [];
  }

  get loaded() {
    return this.#loaded;
  }

  async load(): Promise<void> {}
}

const mime = new Mime();

export { mime };
