import { createHash } from "node:crypto";

function symbolTable(prefix) {
  const values = new Map();
  return (value) => {
    if (!values.has(value)) values.set(value, `${prefix}_${values.size + 1}`);
    return values.get(value);
  };
}

export function binaryRecord(value) {
  const bytes = Buffer.from(value);
  if (bytes.length >= 5 && bytes[0] === 0) {
    const joinRefSize = bytes[1];
    const msgRefSize = bytes[2];
    const topicSize = bytes[3];
    const eventSize = bytes[4];
    const headerEnd = 5 + joinRefSize + msgRefSize + topicSize + eventSize;
    if (headerEnd <= bytes.length) {
      const header = bytes.subarray(5, headerEnd).toString("utf8");
      const joinRef = header.slice(0, joinRefSize);
      const msgRef = header.slice(joinRefSize, joinRefSize + msgRefSize);
      const topic = header.slice(joinRefSize + msgRefSize, joinRefSize + msgRefSize + topicSize);
      const event = header.slice(joinRefSize + msgRefSize + topicSize);
      const payloadBytes = bytes.subarray(headerEnd);
      return {
        encoding: "binary",
        joinRef,
        msgRef,
        topic,
        event,
        payloadLength: payloadBytes.length,
        payloadSha256: createHash("sha256").update(payloadBytes).digest("hex"),
      };
    }
  }
  return {
    encoding: "binary",
    length: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalize(value[key])]),
    );
  }
  return value;
}

function canonicalizeJsCommandJson(text) {
  if (typeof text !== "string" || !text.startsWith("[[")) return text;
  try {
    return JSON.stringify(canonicalize(JSON.parse(text)));
  } catch {
    return text;
  }
}

function canonicalizeHtmlJsAttributes(value) {
  return value.replace(
    /((?:phx-[a-z-]+|data-[a-z0-9-]+)=")(\[\[[^"]+\]\])(")/g,
    (match, before, encodedJson, after) => {
      const decoded = encodedJson.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
      try {
        const canonical = JSON.stringify(canonicalize(JSON.parse(decoded)));
        return `${before}${canonical.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}${after}`;
      } catch {
        return match;
      }
    },
  );
}

export function normalizeTrace(raw) {
  const csrf = symbolTable("CSRF");
  const sessions = symbolTable("SESSION");
  const statics = symbolTable("STATIC");
  const flashes = symbolTable("FLASH");
  const cookies = symbolTable("COOKIE");
  const views = symbolTable("VIEW");
  const joins = symbolTable("JOIN");
  const refs = symbolTable("REF");
  const uploadTokens = symbolTable("UPLOAD_TOKEN");
  const uuids = symbolTable("UUID");

  function normalizeUrl(value) {
    return value.replace(/(https?|wss?):\/\/(127\.0\.0\.1|localhost):\d+/g, "$1://HOST:PORT");
  }

  function normalizeWebSocketUrl(value) {
    const parsed = new URL(value);
    const query = new URLSearchParams();
    for (const [name, entry] of parsed.searchParams) {
      if (name === "_csrf_token") query.append(name, csrf(entry));
      else query.append(name, normalizeUrl(entry));
    }
    return `${parsed.protocol}//HOST:PORT${parsed.pathname}?${query}`;
  }

  function normalizeHtml(value) {
    return canonicalizeHtmlJsAttributes(
      normalizeUrl(value)
        .replace(/(<meta[^>]+name="csrf-token"[^>]+content=")([^"]+)(")/g, (_all, before, token, after) => `${before}${csrf(token)}${after}`)
        .replace(/(data-phx-session=")([^"]+)(")/g, (_all, before, token, after) => `${before}${sessions(token)}${after}`)
        .replace(/(data-phx-static=")([^"]*)(")/g, (_all, before, token, after) => `${before}${statics(token)}${after}`)
        .replace(/((?:id|data-phx-root-id|data-phx-view|data-phx-upload-ref|phx-drop-target)=")(phx-[^"]+)(")/g, (_all, before, token, after) => `${before}${views(token)}${after}`)
        .replace(/(data-phx-id="[mc]\d+-)(phx-[^"]+)(")/g, (_all, before, token, after) => `${before}${views(token)}${after}`),
    );
  }

  function normalizeCookieHeader(value) {
    return value.replace(/(^|,\s*)([^=;,]+)=([^;,]*)/g, (_all, prefix, name, token) => `${prefix}${name}=${cookies(token)}`);
  }

  function normalizeString(key, value) {
    if (key === "_csrf_token") return csrf(value);
    if (key === "session") return sessions(value);
    if (key === "static") return statics(value);
    if (key === "flash") return flashes(value);
    if (key === "token") return uploadTokens(value);
    if (key === "uuid") return uuids(value);
    if (key === "cookieValue") return cookies(value);
    if (key === "set-cookie") return normalizeCookieHeader(value);
    if (key === "date") return "TIMESTAMP_1";
    if (key === "user-agent") return "BROWSER_USER_AGENT_1";
    if (key === "webSocketUrl") return normalizeWebSocketUrl(value);
    if (key === "url" || key === "redirect") return normalizeUrl(value);
    if (key === "html" || key === "dom") return normalizeHtml(value);
    if (key === "click" && value.startsWith("[[")) return normalizeUrl(canonicalizeJsCommandJson(value));
    if (/^lv:phx-/.test(value)) return `lv:${views(value.slice(3))}`;
    if (/^phx-[A-Za-z0-9_-]+$/.test(value)) return views(value);
    return canonicalizeHtmlJsAttributes(
      normalizeUrl(value)
        .replace(
          /((?:id|data-phx-root-id|data-phx-view|data-phx-upload-ref|phx-drop-target)=")(phx-[A-Za-z0-9_-]+)(")/g,
          (_all, before, token, after) => `${before}${views(token)}${after}`,
        )
        .replace(/((?:^|&)_csrf_token=)([^&]*)/g, (_all, prefix, token) => `${prefix}${csrf(decodeURIComponent(token))}`),
    );
  }

  function normalizeObjectKey(key) {
    if (/^phx-[A-Za-z0-9_-]+$/.test(key)) return views(key);
    return key;
  }

  function normalizeValue(value, key = "") {
    if (key === "last_modified" && typeof value === "number") return 0;
    if (typeof value === "string") return normalizeString(key, value);
    if (Array.isArray(value)) return value.map((entry) => normalizeValue(entry));
    if (value && typeof value === "object") {
      const isUploadPreflightResponse =
        Object.prototype.hasOwnProperty.call(value, "config") &&
        Object.prototype.hasOwnProperty.call(value, "entries") &&
        value.entries &&
        typeof value.entries === "object" &&
        !Array.isArray(value.entries);

      return Object.fromEntries(
        Object.entries(value).map(([childKey, childValue]) => {
          const normalizedKey = normalizeObjectKey(childKey);
          if (isUploadPreflightResponse && childKey === "entries") {
            const normalizedEntries = Object.fromEntries(
              Object.entries(childValue).map(([entryRef, entryTokenOrMeta]) => [
                entryRef,
                typeof entryTokenOrMeta === "string"
                  ? uploadTokens(entryTokenOrMeta)
                  : normalizeValue(entryTokenOrMeta, entryRef),
              ]),
            );
            return [normalizedKey, normalizedEntries];
          }
          return [normalizedKey, normalizeValue(childValue, childKey)];
        }),
      );
    }
    return value;
  }

  function normalizeFrame(frame) {
    if (frame.encoding === "binary" && typeof frame.event === "string") {
      return {
        ...frame,
        joinRef: typeof frame.joinRef === "string" ? joins(frame.joinRef) : frame.joinRef,
        msgRef: typeof frame.msgRef === "string" ? refs(frame.msgRef) : frame.msgRef,
      };
    }
    if (frame.encoding !== "text" || !Array.isArray(frame.payload)) return normalizeValue(frame);
    const payload = normalizeValue(frame.payload);
    if (typeof frame.payload[0] === "string") payload[0] = joins(frame.payload[0]);
    if (typeof frame.payload[1] === "string") payload[1] = refs(frame.payload[1]);
    return { ...frame, payload };
  }

  function canonicalizeUploadPipelining(events) {
    const hasUploadFrames = events.some(
      (frame) =>
        (frame.encoding === "binary" && frame.event === "chunk") ||
        (Array.isArray(frame.payload) && frame.payload[3] === "allow_upload"),
    );
    if (!hasUploadFrames) return events;

    // Pair pipelined `progress` and binary `chunk` phx_reply frames directly after
    // their originating request so concurrent lv:* / lvu:* server scheduling never
    // introduces nondeterministic ordering drift across runs or runtimes.
    const progressAndChunkRefs = new Set();
    for (const frame of events) {
      if (frame.direction === "client-to-server") {
        if (frame.encoding === "binary" && frame.event === "chunk" && typeof frame.msgRef === "string") {
          progressAndChunkRefs.add(frame.msgRef);
        } else if (Array.isArray(frame.payload) && frame.payload[3] === "progress" && typeof frame.payload[1] === "string") {
          progressAndChunkRefs.add(frame.payload[1]);
        }
      }
    }

    const deferredReplies = new Map();
    const withoutReplies = [];
    for (const frame of events) {
      if (
        frame.direction === "server-to-client" &&
        Array.isArray(frame.payload) &&
        frame.payload[3] === "phx_reply" &&
        typeof frame.payload[1] === "string" &&
        progressAndChunkRefs.has(frame.payload[1])
      ) {
        deferredReplies.set(frame.payload[1], frame);
        continue;
      }
      withoutReplies.push(frame);
    }

    const ordered = [];
    for (const frame of withoutReplies) {
      ordered.push(frame);
      if (frame.direction === "client-to-server") {
        const ref =
          frame.encoding === "binary" && frame.event === "chunk"
            ? frame.msgRef
            : Array.isArray(frame.payload) && frame.payload[3] === "progress"
              ? frame.payload[1]
              : undefined;
        if (ref && deferredReplies.has(ref)) {
          ordered.push(deferredReplies.get(ref));
          deferredReplies.delete(ref);
        }
      }
    }
    for (const leftover of deferredReplies.values()) {
      ordered.push(leftover);
    }
    return ordered;
  }

  function canonicalizeLeaveTeardown(events) {
    const leaveRefs = new Set();
    for (const frame of events) {
      if (
        frame.direction === "client-to-server" &&
        Array.isArray(frame.payload) &&
        frame.payload[3] === "phx_leave" &&
        typeof frame.payload[1] === "string"
      ) {
        leaveRefs.add(frame.payload[1]);
      }
    }

    return events.filter((frame) => {
      if (frame.direction !== "server-to-client" || !Array.isArray(frame.payload)) {
        return true;
      }
      const [, msgRef, , event, payload] = frame.payload;
      if (event === "phx_close") {
        return false;
      }
      if (
        event === "phx_reply" &&
        typeof msgRef === "string" &&
        leaveRefs.has(msgRef) &&
        payload?.status === "ok" &&
        payload.response &&
        typeof payload.response === "object" &&
        !Array.isArray(payload.response) &&
        Object.keys(payload.response).length === 0
      ) {
        return false;
      }
      return true;
    });
  }

  function canonicalizeAsyncDiffRuns(events) {
    const isUnsolicitedDiff = (frame) =>
      frame?.direction === "server-to-client" &&
      Array.isArray(frame.payload) &&
      frame.payload[1] === null &&
      frame.payload[3] === "diff";

    const result = [];
    let index = 0;
    while (index < events.length) {
      if (!isUnsolicitedDiff(events[index])) {
        result.push(events[index]);
        index += 1;
        continue;
      }

      const [joinRef, , topic] = events[index].payload;
      let end = index + 1;
      while (
        end < events.length &&
        isUnsolicitedDiff(events[end]) &&
        events[end].payload[0] === joinRef &&
        events[end].payload[2] === topic
      ) {
        end += 1;
      }

      if (end - index > 1) {
        const run = events
          .slice(index, end)
          .map((frame) => ({ frame, key: JSON.stringify(canonicalize(frame)) }))
          .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
          .map(({ frame }) => frame);
        result.push(...run);
      } else {
        result.push(events[index]);
      }
      index = end;
    }
    return result;
  }

  return canonicalize({
    schemaVersion: raw.schemaVersion,
    scenarioId: raw.scenarioId,
    capabilityId: raw.capabilityId,
    metadata: raw.metadata,
    http: normalizeValue(raw.http),
    webSocket: {
      url: normalizeString("webSocketUrl", raw.webSocket.url),
      events: canonicalizeAsyncDiffRuns(
        canonicalizeLeaveTeardown(canonicalizeUploadPipelining(raw.webSocket.events.map(normalizeFrame))),
      ),
    },
    domCheckpoints: raw.domCheckpoints.map((checkpoint) => normalizeValue(checkpoint)),
  });
}
