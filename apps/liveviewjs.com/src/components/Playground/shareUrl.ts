function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const writePromise = writer.write(bytes as unknown as BufferSource).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  await writePromise;
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function decompressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const writePromise = writer.write(bytes as unknown as BufferSource).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  await writePromise;
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function encodeCodeToHash(code: string): Promise<string> {
  const utf8Bytes = new TextEncoder().encode(code);
  if (typeof CompressionStream !== "undefined") {
    try {
      const compressed = await compressDeflateRaw(utf8Bytes);
      return `#code=z.${bytesToBase64Url(compressed)}`;
    } catch {
      // Fall back to plain UTF-8 base64url
    }
  }
  return `#code=u.${bytesToBase64Url(utf8Bytes)}`;
}

export async function decodeCodeFromHash(hash: string): Promise<string | null> {
  if (!hash || !hash.includes("code=")) {
    return null;
  }
  const clean = hash.startsWith("#") ? hash.slice(1) : hash;
  const params = new URLSearchParams(clean);
  const raw = params.get("code");
  if (!raw) return null;

  try {
    if (raw.startsWith("z.")) {
      if (typeof DecompressionStream === "undefined") {
        return null;
      }
      const compressed = base64UrlToBytes(raw.slice(2));
      const decompressed = await decompressDeflateRaw(compressed);
      return new TextDecoder().decode(decompressed);
    }
    if (raw.startsWith("u.")) {
      return new TextDecoder().decode(base64UrlToBytes(raw.slice(2)));
    }
    // Support bare base64url UTF-8 as well
    return new TextDecoder().decode(base64UrlToBytes(raw));
  } catch {
    return null;
  }
}
