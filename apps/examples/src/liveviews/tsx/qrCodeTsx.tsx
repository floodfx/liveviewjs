import { createLiveView } from "liveviewjs";

export type QrErrorCorrection = "L" | "M" | "Q" | "H";

export interface QrMatrixResult {
  version: number;
  size: number;
  mask: number;
  ecc: QrErrorCorrection;
  byteLength: number;
  modules: boolean[][];
}

export interface QrCodeContext {
  text: string;
  ecc: QrErrorCorrection;
  fgColor: string;
  bgColor: string;
  pixelSize: number;
}

export type QrCodeEvents =
  | {
      type: "update";
      text?: string;
      ecc?: string;
      fgColor?: string;
      bgColor?: string;
      pixelSize?: string;
    }
  | { type: "apply-preset"; text: string }
  | { type: "apply-theme"; fg: string; bg: string };

interface VersionSpec {
  version: number;
  alignment: readonly number[];
  ecc: Record<
    QrErrorCorrection,
    {
      ecPerBlock: number;
      blocks: ReadonlyArray<{ count: number; dataCodewords: number }>;
    }
  >;
}

// ISO/IEC 18004 Table 9 specs for Versions 1–6 (Byte mode supports up to 134 UTF-8 bytes at ECC L)
const QR_VERSIONS: readonly VersionSpec[] = [
  {
    version: 1,
    alignment: [],
    ecc: {
      L: { ecPerBlock: 7, blocks: [{ count: 1, dataCodewords: 19 }] },
      M: { ecPerBlock: 10, blocks: [{ count: 1, dataCodewords: 16 }] },
      Q: { ecPerBlock: 13, blocks: [{ count: 1, dataCodewords: 13 }] },
      H: { ecPerBlock: 17, blocks: [{ count: 1, dataCodewords: 9 }] },
    },
  },
  {
    version: 2,
    alignment: [6, 18],
    ecc: {
      L: { ecPerBlock: 10, blocks: [{ count: 1, dataCodewords: 34 }] },
      M: { ecPerBlock: 16, blocks: [{ count: 1, dataCodewords: 28 }] },
      Q: { ecPerBlock: 22, blocks: [{ count: 1, dataCodewords: 22 }] },
      H: { ecPerBlock: 28, blocks: [{ count: 1, dataCodewords: 16 }] },
    },
  },
  {
    version: 3,
    alignment: [6, 22],
    ecc: {
      L: { ecPerBlock: 15, blocks: [{ count: 1, dataCodewords: 55 }] },
      M: { ecPerBlock: 26, blocks: [{ count: 1, dataCodewords: 44 }] },
      Q: { ecPerBlock: 18, blocks: [{ count: 2, dataCodewords: 17 }] },
      H: { ecPerBlock: 22, blocks: [{ count: 2, dataCodewords: 13 }] },
    },
  },
  {
    version: 4,
    alignment: [6, 26],
    ecc: {
      L: { ecPerBlock: 20, blocks: [{ count: 1, dataCodewords: 80 }] },
      M: { ecPerBlock: 18, blocks: [{ count: 2, dataCodewords: 32 }] },
      Q: { ecPerBlock: 26, blocks: [{ count: 2, dataCodewords: 24 }] },
      H: { ecPerBlock: 16, blocks: [{ count: 4, dataCodewords: 9 }] },
    },
  },
  {
    version: 5,
    alignment: [6, 30],
    ecc: {
      L: { ecPerBlock: 26, blocks: [{ count: 1, dataCodewords: 108 }] },
      M: { ecPerBlock: 24, blocks: [{ count: 2, dataCodewords: 43 }] },
      Q: {
        ecPerBlock: 18,
        blocks: [
          { count: 2, dataCodewords: 15 },
          { count: 2, dataCodewords: 16 },
        ],
      },
      H: {
        ecPerBlock: 22,
        blocks: [
          { count: 2, dataCodewords: 11 },
          { count: 2, dataCodewords: 12 },
        ],
      },
    },
  },
  {
    version: 6,
    alignment: [6, 34],
    ecc: {
      L: { ecPerBlock: 18, blocks: [{ count: 2, dataCodewords: 68 }] },
      M: { ecPerBlock: 16, blocks: [{ count: 4, dataCodewords: 27 }] },
      Q: { ecPerBlock: 24, blocks: [{ count: 4, dataCodewords: 19 }] },
      H: { ecPerBlock: 28, blocks: [{ count: 4, dataCodewords: 15 }] },
    },
  },
];

const ECC_FORMAT_BITS: Record<QrErrorCorrection, number> = {
  L: 0b01,
  M: 0b00,
  Q: 0b11,
  H: 0b10,
};

const utf8Encoder = new TextEncoder();

function gfMul(a: number, b: number): number {
  let result = 0;
  let x = a;
  let y = b;
  for (let i = 0; i < 8; i++) {
    if ((y & 1) !== 0) result ^= x;
    const carry = (x & 0x80) !== 0;
    x = (x << 1) & 0xff;
    if (carry) x ^= 0x1d;
    y >>= 1;
  }
  return result;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  const poly = new Uint8Array(degree);
  poly[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      poly[j] = gfMul(poly[j], root);
      if (j + 1 < degree) {
        poly[j] ^= poly[j + 1];
      }
    }
    root = gfMul(root, 0x02);
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let j = 0; j < ecLen; j++) {
      rem[j] ^= gfMul(gen[j], factor);
    }
  }
  return rem;
}

function maskBit(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
}

function computeFormatBits(ecc: QrErrorCorrection, mask: number): number {
  const data = (ECC_FORMAT_BITS[ecc] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function drawFormatBits(
  modules: boolean[][],
  isFunction: boolean[][],
  ecc: QrErrorCorrection,
  mask: number
): void {
  const size = modules.length;
  const bits = computeFormatBits(ecc, mask);
  const setFn = (r: number, c: number, dark: boolean) => {
    modules[r][c] = dark;
    isFunction[r][c] = true;
  };

  for (let i = 0; i <= 5; i++) setFn(i, 8, ((bits >> i) & 1) !== 0);
  setFn(7, 8, ((bits >> 6) & 1) !== 0);
  setFn(8, 8, ((bits >> 7) & 1) !== 0);
  setFn(8, 7, ((bits >> 8) & 1) !== 0);
  for (let i = 9; i < 15; i++) setFn(8, 14 - i, ((bits >> i) & 1) !== 0);

  for (let i = 0; i < 8; i++) setFn(8, size - 1 - i, ((bits >> i) & 1) !== 0);
  for (let i = 8; i < 15; i++) setFn(size - 15 + i, 8, ((bits >> i) & 1) !== 0);
  setFn(size - 8, 8, true); // ISO dark module
}

function evaluatePenalty(modules: boolean[][]): number {
  const size = modules.length;
  let penalty = 0;

  // Rule 1: 5+ consecutive same-colored modules in rows & columns
  for (let r = 0; r < size; r++) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      if (modules[r][c] === runColor) {
        runLen += 1;
        if (runLen === 5) penalty += 3;
        else if (runLen > 5) penalty += 1;
      } else {
        runColor = modules[r][c];
        runLen = 1;
      }
    }
  }
  for (let c = 0; c < size; c++) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      if (modules[r][c] === runColor) {
        runLen += 1;
        if (runLen === 5) penalty += 3;
        else if (runLen > 5) penalty += 1;
      } else {
        runColor = modules[r][c];
        runLen = 1;
      }
    }
  }

  // Rule 2: 2x2 same-colored blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const color = modules[r][c];
      if (
        color === modules[r][c + 1] &&
        color === modules[r + 1][c] &&
        color === modules[r + 1][c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 4: balance of dark modules
  let darkCount = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) darkCount += 1;
    }
  }
  const total = size * size;
  const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
  penalty += k * 10;

  return penalty;
}

/**
 * Pure TypeScript, zero-dependency ISO/IEC 18004 QR Code matrix generator (Versions 1–6, Byte mode).
 */
export function encodeQrMatrix(text: string, ecc: QrErrorCorrection = "M"): QrMatrixResult | null {
  const bytes = utf8Encoder.encode(text);
  // Byte mode header for versions 1–6 is 4 bits (mode 0100) + 8 bits (length) = 12 bits
  const requiredBits = 12 + bytes.length * 8;

  const spec = QR_VERSIONS.find((v) => {
    const totalDataCodewords = v.ecc[ecc].blocks.reduce(
      (sum, b) => sum + b.count * b.dataCodewords,
      0
    );
    return requiredBits <= totalDataCodewords * 8;
  });
  if (!spec) return null;

  const eccSpec = spec.ecc[ecc];
  const totalDataCodewords = eccSpec.blocks.reduce((sum, b) => sum + b.count * b.dataCodewords, 0);

  // Build data bitstream
  const bits: number[] = [];
  const pushBits = (value: number, bitLen: number) => {
    for (let i = bitLen - 1; i >= 0; i--) {
      bits.push((value >> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode indicator
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }
  const capacityBits = totalDataCodewords * 8;
  const terminatorLen = Math.min(4, capacityBits - bits.length);
  pushBits(0, terminatorLen);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const dataCodewords = new Uint8Array(totalDataCodewords);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bits[i + j];
    }
    dataCodewords[byteIdx++] = b;
  }
  const padBytes = [0xec, 0x11];
  let padToggle = 0;
  while (byteIdx < totalDataCodewords) {
    dataCodewords[byteIdx++] = padBytes[padToggle];
    padToggle ^= 1;
  }

  // Split into RS blocks and compute EC codewords
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const group of eccSpec.blocks) {
    for (let i = 0; i < group.count; i++) {
      const block = dataCodewords.slice(offset, offset + group.dataCodewords);
      offset += group.dataCodewords;
      dataBlocks.push(block);
      ecBlocks.push(rsComputeRemainder(block, eccSpec.ecPerBlock));
    }
  }

  // Interleave data codewords, then EC codewords
  const interleaved: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) interleaved.push(block[i]);
    }
  }
  for (let i = 0; i < eccSpec.ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      interleaved.push(ec[i]);
    }
  }

  // Build base module grid + function module mask
  const size = 17 + 4 * spec.version;
  const baseModules: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );
  const isFunction: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      baseModules[r][c] = dark;
      isFunction[r][c] = true;
    }
  };

  // Timing patterns
  for (let i = 0; i < size; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Three 7x7 finder patterns + 1-module white separator
  const drawFinder = (centerRow: number, centerCol: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const dark = dist !== 2 && dist !== 4;
        setFn(centerRow + dy, centerCol + dx, dark);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(3, size - 4);
  drawFinder(size - 4, 3);

  // Alignment patterns (Versions 2–6)
  for (const rCenter of spec.alignment) {
    for (const cCenter of spec.alignment) {
      if (isFunction[rCenter][cCenter]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFn(rCenter + dy, cCenter + dx, dist !== 1);
        }
      }
    }
  }

  // Reserve format info cells with dummy mask 0 before zig-zag data placement
  drawFormatBits(baseModules, isFunction, ecc, 0);

  // Place interleaved codeword bits in zig-zag order
  let bitPos = 0;
  const totalBits = interleaved.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let colOffset = 0; colOffset < 2; colOffset++) {
        const c = right - colOffset;
        if (!isFunction[r][c]) {
          let dark = false;
          if (bitPos < totalBits) {
            dark = ((interleaved[bitPos >> 3] >> (7 - (bitPos & 7))) & 1) !== 0;
            bitPos += 1;
          }
          baseModules[r][c] = dark;
        }
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 mask patterns and select the lowest-penalty pattern
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules = baseModules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) => (!isFunction[r][c] && maskBit(mask, r, c) ? !val : val))
    );
    drawFormatBits(candidate, isFunction, ecc, mask);
    const penalty = evaluatePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  return {
    version: spec.version,
    size,
    mask: bestMask,
    ecc,
    byteLength: bytes.length,
    modules: bestModules,
  };
}

function buildQrSvgPath(modules: boolean[][], quietZone: number): string {
  const size = modules.length;
  const segments: string[] = [];
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!modules[r][c]) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < size && modules[r][c]) {
        c += 1;
      }
      const width = c - start;
      segments.push(`M${start + quietZone} ${r + quietZone}h${width}v1h-${width}z`);
    }
  }
  return segments.join("");
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: "LiveViewJS", value: "https://liveviewjs.com" },
  { label: "GitHub", value: "https://github.com/floodfx/liveviewjs" },
  { label: "Wi-Fi Guest", value: "WIFI:T:WPA;S:LiveViewGuest;P:phoenix1218;;" },
  { label: "Hello TSX", value: "LiveViewJS pure server-rendered SVG QR!" },
];

const COLOR_SWATCHES: ReadonlyArray<{ label: string; fg: string; bg: string }> = [
  { label: "Brand Teal", fg: "#09909a", bg: "#ffffff" },
  { label: "Classic Ink", fg: "#0f172a", bg: "#ffffff" },
  { label: "Midnight", fg: "#0cafba", bg: "#0f172a" },
  { label: "Indigo", fg: "#312e81", bg: "#eef2ff" },
];

export const tsxQrCodeLiveView = createLiveView<QrCodeContext, QrCodeEvents>({
  mount(socket) {
    socket.assign({
      text: "https://liveviewjs.com",
      ecc: "M",
      fgColor: "#0f172a",
      bgColor: "#ffffff",
      pixelSize: 240,
    });
  },
  handleEvent(event, socket) {
    const ctx = socket.context;
    switch (event.type) {
      case "update": {
        const text = typeof event.text === "string" ? event.text : ctx.text;
        const ecc: QrErrorCorrection =
          event.ecc === "L" || event.ecc === "M" || event.ecc === "Q" || event.ecc === "H"
            ? event.ecc
            : ctx.ecc;
        const fgColor =
          typeof event.fgColor === "string" && HEX_COLOR_RE.test(event.fgColor)
            ? event.fgColor
            : ctx.fgColor;
        const bgColor =
          typeof event.bgColor === "string" && HEX_COLOR_RE.test(event.bgColor)
            ? event.bgColor
            : ctx.bgColor;
        const parsedSize = Number.parseInt(event.pixelSize ?? "", 10);
        const pixelSize =
          Number.isFinite(parsedSize) && parsedSize >= 140 && parsedSize <= 360
            ? parsedSize
            : ctx.pixelSize;

        socket.assign({ text, ecc, fgColor, bgColor, pixelSize });
        break;
      }
      case "apply-preset": {
        socket.assign({ text: event.text });
        break;
      }
      case "apply-theme": {
        if (HEX_COLOR_RE.test(event.fg) && HEX_COLOR_RE.test(event.bg)) {
          socket.assign({ fgColor: event.fg, bgColor: event.bg });
        }
        break;
      }
    }
  },
  render(ctx) {
    const qr = encodeQrMatrix(ctx.text || " ", ctx.ecc);
    const quietZone = 4;
    const viewBoxSize = qr ? qr.size + quietZone * 2 : 29;
    const pathData = qr ? buildQrSvgPath(qr.modules, quietZone) : "";

    return (
      <section
        id="tsx-qr-code"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="mb-1">SVG QR Code Generator</h1>
            <p className="m-0 text-sm text-slate-600">
              Zero-dependency ISO/IEC 18004 Reed-Solomon encoder rendering a scannable server-side
              SVG over LiveView diffs.
            </p>
          </div>
          {qr && (
            <span
              id="qr-meta-badge"
              className="inline-flex items-center rounded-full border border-brand/25 bg-teal-50 px-3 py-1 font-mono text-xs font-semibold text-brand-dark">
              V{qr.version} · {qr.size}×{qr.size} · ECC {qr.ecc}
            </span>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form phx-change="update" className="space-y-4">
            <div>
              <label htmlFor="qr-text-input">Payload text or URL</label>
              <input
                id="qr-text-input"
                type="text"
                name="text"
                value={ctx.text}
                phx-debounce="150"
                placeholder="https://liveviewjs.com"
                autocomplete="off"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    phx-click="apply-preset"
                    phx-value-text={preset.value}
                    className="rounded-full px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-brand hover:text-brand-dark">
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="qr-ecc-select">Error correction</label>
                <select
                  id="qr-ecc-select"
                  name="ecc"
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25">
                  <option value="L" selected={ctx.ecc === "L"}>
                    L — Low (7% recovery)
                  </option>
                  <option value="M" selected={ctx.ecc === "M"}>
                    M — Medium (15% recovery)
                  </option>
                  <option value="Q" selected={ctx.ecc === "Q"}>
                    Q — Quartile (25% recovery)
                  </option>
                  <option value="H" selected={ctx.ecc === "H"}>
                    H — High (30% recovery)
                  </option>
                </select>
              </div>

              <div>
                <label htmlFor="qr-size-select">Preview size</label>
                <select
                  id="qr-size-select"
                  name="pixelSize"
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25">
                  <option value="160" selected={ctx.pixelSize === 160}>
                    Compact (160px)
                  </option>
                  <option value="240" selected={ctx.pixelSize === 240}>
                    Standard (240px)
                  </option>
                  <option value="300" selected={ctx.pixelSize === 300}>
                    Large (300px)
                  </option>
                  <option value="340" selected={ctx.pixelSize === 340}>
                    Poster (340px)
                  </option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="qr-fg-color">Foreground</label>
                <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
                  <input
                    id="qr-fg-color"
                    type="color"
                    name="fgColor"
                    value={ctx.fgColor}
                    className="h-7 w-9 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="font-mono text-xs text-slate-600">{ctx.fgColor}</span>
                </div>
              </div>
              <div>
                <label htmlFor="qr-bg-color">Background</label>
                <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
                  <input
                    id="qr-bg-color"
                    type="color"
                    name="bgColor"
                    value={ctx.bgColor}
                    className="h-7 w-9 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="font-mono text-xs text-slate-600">{ctx.bgColor}</span>
                </div>
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Color themes</span>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.label}
                    type="button"
                    phx-click="apply-theme"
                    phx-value-fg={swatch.fg}
                    phx-value-bg={swatch.bg}
                    className="gap-1.5 px-2.5 py-1 text-xs">
                    <span
                      className="inline-block h-3 w-3 rounded-full border border-slate-300"
                      style={`background-color: ${swatch.fg};`}
                    />
                    {swatch.label}
                  </button>
                ))}
              </div>
            </div>
          </form>

          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-6">
            {qr ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                  <svg
                    id="qr-code-svg"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
                    width={ctx.pixelSize}
                    height={ctx.pixelSize}
                    role="img"
                    aria-label={`QR code encoding ${ctx.text}`}
                    style="shape-rendering: crispEdges; display: block;">
                    <rect width={viewBoxSize} height={viewBoxSize} fill={ctx.bgColor} />
                    <path d={pathData} fill={ctx.fgColor} />
                  </svg>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3 font-mono text-xs text-slate-500">
                  <span>{qr.byteLength} UTF-8 bytes</span>
                  <span>·</span>
                  <span>Mask #{qr.mask}</span>
                  <span>·</span>
                  <span>1 SVG &lt;path&gt;</span>
                </div>
              </>
            ) : (
              <div
                id="qr-overflow-error"
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 text-center text-sm text-rose-800">
                Payload exceeds Version 6 capacity for ECC {ctx.ecc}. Shorten the text or lower the
                error correction level to L.
              </div>
            )}
          </div>
        </div>
      </section>
    );
  },
});
