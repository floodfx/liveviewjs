/*
 * Cross-platform MIME type lookup with a built-in offline table of common
 * types and optional on-demand hydration from mime-db.
 */
const MIME_DB_URL = "https://cdn.jsdelivr.net/gh/jshttp/mime-db@master/db.json";

export type MimeSource = "apache" | "iana" | "nginx";

interface MimeEntry {
  /**
   * Where the mime type is defined. If not set, it's probably a custom media type.
   */
  source?: string;
  /**
   * Known extensions associated with this mime type
   */
  extensions?: string[];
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
  "application/octet-stream": { source: "iana", extensions: ["bin", "dms", "lrf", "mar", "so", "dist", "pkg", "bpk", "dump", "elc", "deploy", "exe", "dll", "deb", "dmg", "iso", "img", "msi", "msp", "msm", "buffer"], compressible: false },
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
  "text/plain": { source: "iana", extensions: ["txt", "text", "conf", "def", "list", "log", "in", "ini"], compressible: true, charset: "UTF-8" },
  "video/mp4": { source: "iana", extensions: ["mp4", "mp4v", "mpg4"], compressible: false },
  "video/ogg": { source: "iana", extensions: ["ogv"], compressible: false },
  "video/webm": { source: "iana", extensions: ["webm"], compressible: false },
};

/**
 * A class for looking up mime type extensions built on top of a built-in table
 * and optional on-demand mime-db loading.
 */
class Mime {
  db: MimeDB;
  extensions: { [key: string]: string[] } = {};
  #loaded: boolean = false;

  constructor() {
    // Do NOT call fetch() / load() in constructor so runtimes like Cloudflare
    // workerd can import liveviewjs at module initialization without failing
    // global-scope I/O restrictions.
    this.db = { ...BUILTIN_MIME_DB };
    this.#rebuildExtensions();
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
    return this.db[mimeType]?.extensions || [];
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

  async load() {
    if (this.loaded) return;
    try {
      let fetchedDb: MimeDB;
      if (globalThis && !globalThis.fetch) {
        // only Node 18+ and modern runtimes have fetch so fall back to https
        // implementation if globalThis.fetch is not defined.
        fetchedDb = await nodeHttpFetch<MimeDB>(MIME_DB_URL);
      } else {
        const res = await fetch(MIME_DB_URL);
        // istanbul ignore next
        if (!res.ok) {
          // istanbul ignore next
          throw new Error(`Failed to load mime-db: ${res.status} ${res.statusText}`);
        }
        fetchedDb = await res.json();
      }

      this.db = { ...BUILTIN_MIME_DB, ...fetchedDb };
      this.#rebuildExtensions();
      this.#loaded = true;
    } catch (e) {
      // istanbul ignore next
      console.error(e);
      // istanbul ignore next
      this.#loaded = false;
    }
  }
}

/**
 * Fallback implementation of getting JSON from a URL for Node <18.
 * @param url the url to fetch
 * @returns the JSON object returned from the URL
 */
export function nodeHttpFetch<T>(url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const https = require("https");

    https.get(url, (res: any) => {
      if (res.statusCode !== 200) {
        res.resume(); // ignore response body
        reject(res.statusCode);
      }

      let data = "";
      res.on("data", (chunk: any) => {
        data += chunk;
      });

      res.on("close", () => {
        resolve(JSON.parse(data) as T);
      });
    });
  });
}

const mime = new Mime();

export { mime };
