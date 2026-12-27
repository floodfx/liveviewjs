function firstDifference(actual, expected, path = "trace") {
  if (Object.is(actual, expected)) return undefined;
  if (typeof actual !== typeof expected || actual === null || expected === null) return path;

  if (Array.isArray(actual) || Array.isArray(expected)) {
    if (!Array.isArray(actual) || !Array.isArray(expected) || actual.length !== expected.length) return `${path}.length`;
    for (let index = 0; index < actual.length; index += 1) {
      const difference = firstDifference(actual[index], expected[index], `${path}[${index}]`);
      if (difference) return difference;
    }
    return undefined;
  }

  if (typeof actual === "object") {
    const actualKeys = Object.keys(actual).sort();
    const expectedKeys = Object.keys(expected).sort();
    if (actualKeys.join("\0") !== expectedKeys.join("\0")) return `${path}.keys`;
    for (const key of actualKeys) {
      const difference = firstDifference(actual[key], expected[key], `${path}.${key}`);
      if (difference) return difference;
    }
    return undefined;
  }
  return path;
}

export function assertFixtureMatches(actual, expected, scenarioId) {
  const difference = firstDifference(actual, expected);
  if (difference) throw new Error(`fixture drift: ${scenarioId} at ${difference}`);
}

function canonicalizeJsonValue(value) {
  if (Array.isArray(value)) return value.map(canonicalizeJsonValue);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = canonicalizeJsonValue(value[key]);
    }
    return out;
  }
  return value;
}

function canonicalizeJsCommandJson(text) {
  if (typeof text !== "string" || !text.startsWith("[")) return text;
  try {
    return JSON.stringify(canonicalizeJsonValue(JSON.parse(text)));
  } catch {
    return text;
  }
}

function normalizeOutcomeForComparison(outcome) {
  if (!outcome || typeof outcome !== "object") return outcome;
  if (!Array.isArray(outcome.controls)) return outcome;
  return {
    ...outcome,
    controls: outcome.controls.map((control) => ({
      ...control,
      click: canonicalizeJsCommandJson(control.click),
    })),
  };
}

export function assertBrowserOutcomesMatch(actualCheckpoints, oracleCheckpoints, scenarioId) {
  const actual = actualCheckpoints.map(({ name, outcome }) => ({ name, outcome: normalizeOutcomeForComparison(outcome) }));
  const oracle = oracleCheckpoints.map(({ name, outcome }) => ({ name, outcome: normalizeOutcomeForComparison(outcome) }));
  const difference = firstDifference(actual, oracle, "outcomes");
  if (difference) throw new Error(`browser outcome drift: ${scenarioId} at ${difference}`);
}

function normalizeStaticChunk(chunk) {
  if (typeof chunk !== "string") return chunk;
  if (/^[ \t]*\r?\n[ \t\r\n]*$/.test(chunk)) return "";
  return chunk
    .replace(/>\s+</g, "><")
    .replace(/^\s+</, "<")
    .replace(/>\s+$/, ">");
}

function normalizeJsAttrString(value) {
  if (typeof value !== "string") return value;
  const match = value.match(/^( phx-[a-z-]+=")(\[.*\])(")$/);
  if (!match) return value;
  const decoded = match[2].replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  try {
    const canonical = JSON.stringify(canonicalizeJsonValue(JSON.parse(decoded)));
    return `${match[1]}${canonical.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}${match[3]}`;
  } catch {
    return value;
  }
}

function normalizeTreeTemplates(tree) {
  if (typeof tree === "string") return normalizeJsAttrString(tree);
  if (Array.isArray(tree)) return tree.map(normalizeTreeTemplates);
  if (!tree || typeof tree !== "object") return tree;
  const out = {};
  for (const [key, value] of Object.entries(tree)) {
    if (key === "p" && value && typeof value === "object" && !Array.isArray(value)) {
      const normalizedPool = {};
      for (const [templateId, chunks] of Object.entries(value)) {
        normalizedPool[templateId] = Array.isArray(chunks) ? chunks.map(normalizeStaticChunk) : chunks;
      }
      out[key] = normalizedPool;
    } else if (key === "s" && Array.isArray(value)) {
      out[key] = value.map(normalizeStaticChunk);
    } else {
      out[key] = normalizeTreeTemplates(value);
    }
  }
  return out;
}

function isNoopTransportFrame(frame) {
  if (!Array.isArray(frame?.payload)) return false;
  const [, , , event, payload] = frame.payload;
  if (event === "phx_close") return true;
  if (
    event === "diff" &&
    payload &&
    typeof payload === "object" &&
    Object.keys(payload).length === 1 &&
    Array.isArray(payload.e) &&
    payload.e.length === 0
  ) {
    return true;
  }
  return false;
}

function protocolLifecycle(events) {
  return events.filter((frame) => !isNoopTransportFrame(frame)).map((frame) => {
    if (frame.encoding === "binary") {
      return {
        direction: frame.direction,
        encoding: "binary",
        joinRef: frame.joinRef,
        msgRef: frame.msgRef,
        topic: frame.topic,
        event: frame.event,
        payloadLength: frame.payloadLength,
        payloadSha256: frame.payloadSha256,
      };
    }
    if (!frame.payload) return { type: frame.type };
    const [joinRef, msgRef, topic, event, payload] = frame.payload;
    const lifecycle = {
      direction: frame.direction,
      joinRef,
      msgRef,
      topic,
      event,
    };

    if (event === "phx_join") {
      lifecycle.payload = {
        keys: Object.keys(payload).sort(),
        parameterKeys: Object.keys(payload.params ?? {}).sort(),
      };
    } else if (event === "event") {
      if (typeof payload.value === "string") {
        lifecycle.payload = {
          event: payload.event,
          type: payload.type,
          formKeys: [...new URLSearchParams(payload.value).keys()].sort(),
        };
      } else {
        lifecycle.payload = {
          event: payload.event,
          type: payload.type,
          valueKeys: Object.keys(payload.value ?? {}).sort(),
        };
      }
    } else if (event === "phx_reply") {
      const rawTree = payload.response?.rendered ?? payload.response?.diff;
      lifecycle.payload = {
        status: payload.status,
        responseKeys: Object.keys(payload.response ?? {}).sort(),
        liveViewVersion: payload.response?.liveview_version,
        tree: normalizeTreeTemplates(rawTree),
      };
      if (payload.response?.live_redirect !== undefined) {
        lifecycle.payload.liveRedirect = payload.response.live_redirect;
      }
      if (payload.response?.redirect !== undefined) {
        lifecycle.payload.redirect = payload.response.redirect;
      }
      if (payload.response?.config !== undefined) {
        lifecycle.payload.config = payload.response.config;
      }
      if (payload.response?.entries !== undefined) {
        lifecycle.payload.entries = payload.response.entries;
      }
      if (payload.response?.errors !== undefined) {
        lifecycle.payload.errors = payload.response.errors;
      }
      if (payload.response?.error !== undefined) {
        lifecycle.payload.error = payload.response.error;
      }
      if (payload.response?.ref !== undefined) {
        lifecycle.payload.ref = payload.response.ref;
      }
    } else if (event === "allow_upload") {
      lifecycle.payload = {
        ref: payload.ref,
        entries: (payload.entries ?? []).map((entry) => ({
          ref: entry.ref,
          name: entry.name,
          size: entry.size,
          type: entry.type,
        })),
      };
    } else if (event === "progress") {
      lifecycle.payload = {
        ref: payload.ref,
        entry_ref: payload.entry_ref,
        progress: payload.progress,
      };
    } else if (event === "diff") {
      lifecycle.payload = {
        tree: normalizeTreeTemplates(payload),
      };
    } else if (event === "live_patch") {
      if (payload?.url !== undefined) {
        lifecycle.payload = { url: payload.url };
      } else {
        lifecycle.payload = { kind: payload?.kind, to: payload?.to };
      }
    } else if (event === "live_redirect") {
      lifecycle.payload = {
        kind: payload?.kind,
        to: payload?.to,
        ...(payload?.flash !== undefined ? { flash: payload.flash } : {}),
      };
    } else if (event === "phx_leave") {
      lifecycle.payload = {};
    }

    return lifecycle;
  });
}

function isUploadTrace(events) {
  return events.some(
    (frame) =>
      (frame.encoding === "binary" && frame.event === "chunk") ||
      (Array.isArray(frame.payload) && frame.payload[3] === "allow_upload"),
  );
}

function uploadProtocolLifecycle(events) {
  // For upload traces, Elixir's UploadChannel emits async OTP `diff` frames after
  // `lvu:*` join and after `consume_uploaded_entries`, and re-evaluates unchanged
  // `@uploads` slots inside diffs. Verify:
  // 1) Initial `lv:*` phx_join + rendered tree + liveViewVersion verbatim
  // 2) Exact sequence of client-to-server `event`, `allow_upload`, `progress` frames
  // 3) Exact `allow_upload` reply metadata (`config`, `entries`, `errors`, `error`, `ref`)
  // 4) Exact sequence of `lvu:*` join/reply + binary `chunk` (length + SHA-256) + reply frames
  // 5) Exact `status` of every `phx_reply`
  return protocolLifecycle(events)
    .filter((entry) => entry.event !== "diff")
    .map((entry) => {
      if (entry.event === "phx_reply" && entry.payload) {
        const isInitialJoinReply = entry.payload.liveViewVersion !== undefined;
        if (isInitialJoinReply) {
          return entry;
        }
        const { tree: _tree, responseKeys: _responseKeys, ...restPayload } = entry.payload;
        return {
          ...entry,
          payload: restPayload,
        };
      }
      return entry;
    });
}

export function assertProtocolLifecycleMatches(actualEvents, oracleEvents, scenarioId) {
  const actual = isUploadTrace(actualEvents) || isUploadTrace(oracleEvents)
    ? uploadProtocolLifecycle(actualEvents)
    : protocolLifecycle(actualEvents);
  const oracle = isUploadTrace(actualEvents) || isUploadTrace(oracleEvents)
    ? uploadProtocolLifecycle(oracleEvents)
    : protocolLifecycle(oracleEvents);
  const difference = firstDifference(actual, oracle, "protocolLifecycle");
  if (difference) throw new Error(`protocol lifecycle drift: ${scenarioId} at ${difference}`);
}

export function assertRuntimeHygiene(diagnostics, scenarioId, options = {}) {
  const scope = options.targetLabel ? `${options.targetLabel} (${scenarioId})` : scenarioId;
  const pageErrors = diagnostics?.pageErrors ?? [];
  if (pageErrors.length > 0) {
    throw new Error(`runtime hygiene failure in ${scope}: uncaught pageerror: ${pageErrors[0]}`);
  }

  const consoleErrors = diagnostics?.consoleErrors ?? [];
  if (consoleErrors.length > 0) {
    const first = typeof consoleErrors[0] === "string" ? consoleErrors[0] : consoleErrors[0]?.text ?? JSON.stringify(consoleErrors[0]);
    throw new Error(`runtime hygiene failure in ${scope}: console.error: ${first}`);
  }

  const protocolWarnings = diagnostics?.protocolWarnings ?? [];
  if (protocolWarnings.length > 0) {
    const first = typeof protocolWarnings[0] === "string" ? protocolWarnings[0] : protocolWarnings[0]?.text ?? JSON.stringify(protocolWarnings[0]);
    throw new Error(`runtime hygiene failure in ${scope}: protocol warning: ${first}`);
  }

  const requestFailures = diagnostics?.requestFailures ?? [];
  if (requestFailures.length > 0) {
    const first = requestFailures[0];
    const detail = typeof first === "string" ? first : `${first.method ?? "GET"} ${first.url ?? ""} (${first.errorText ?? "failed"})`;
    throw new Error(`runtime hygiene failure in ${scope}: request failed: ${detail}`);
  }

  const socketErrors = diagnostics?.socketErrors ?? [];
  if (socketErrors.length > 0) {
    throw new Error(`runtime hygiene failure in ${scope}: WebSocket error: ${socketErrors[0]}`);
  }

  const unexpectedSocketCloses = diagnostics?.unexpectedSocketCloses ?? 0;
  if (unexpectedSocketCloses !== 0) {
    throw new Error(
      `runtime hygiene failure in ${scope}: unexpected WebSocket close before disconnect (count=${unexpectedSocketCloses})`,
    );
  }

  if (options.allowProtocolErrors !== true) {
    for (const frame of diagnostics?.webSocketEvents ?? []) {
      if (frame?.direction !== "server-to-client" || !Array.isArray(frame.payload)) continue;
      const [, , , event, payload] = frame.payload;
      if (event === "phx_error") {
        throw new Error(
          `runtime hygiene failure in ${scope}: server sent phx_error frame: ${JSON.stringify(frame.payload)}`,
        );
      }
      if (event === "phx_reply" && payload?.status !== "ok") {
        throw new Error(
          `runtime hygiene failure in ${scope}: server sent phx_reply with status "${payload?.status ?? "missing"}": ${JSON.stringify(frame.payload)}`,
        );
      }
    }
  }
}
