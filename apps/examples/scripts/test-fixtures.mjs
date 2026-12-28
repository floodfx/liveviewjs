/**
 * Deterministic external API fixtures used ONLY inside test scripts
 * (`smoke-browser.mjs`, `smoke-browser-wasm.mjs`) so CI never depends on external network uptime,
 * while the actual demo apps always hit real live APIs with zero fake offline UI toggles.
 */

const nowSec = Math.floor(Date.now() / 1000);

export const HN_MOCK_STORIES = {
  top: [41001, 41002, 41003, 41004, 41005, 41006],
  new: [41006, 41005, 41004, 41003, 41002, 41001],
  best: [41002, 41001, 41004, 41003, 41005, 41006],
  ask: [41005, 41003],
  show: [41001, 41004],
};

export const HN_MOCK_ITEMS = {
  41001: {
    id: 41001,
    type: "story",
    title: "Show HN: LiveViewJS – Phoenix LiveView 1.2.18 Wire Parity in TypeScript",
    by: "floodfx",
    score: 342,
    time: nowSec - 1800,
    descendants: 48,
    url: "https://liveviewjs.com/docs/intro",
    kids: [42001, 42002],
  },
  41002: {
    id: 41002,
    type: "story",
    title: "SQLite 3.55 WASM with OPFS SAHPool without COOP/COEP headers",
    by: "sqlite_fan",
    score: 289,
    time: nowSec - 3600,
    descendants: 91,
    url: "https://sqlite.org/wasm/doc/trunk/persistence.md",
    kids: [42003],
  },
  41003: {
    id: 41003,
    type: "story",
    title: "Keyed km Diffing: Moving DOM Nodes Without Re-Sending Payload Data",
    by: "diff_engineer",
    score: 214,
    time: nowSec - 5400,
    descendants: 34,
    url: "https://hexdocs.pm/phoenix_live_view",
    kids: [],
  },
  41004: {
    id: 41004,
    type: "story",
    title: "Show HN: Zero-Host Interactive Docs Running Server Code in a Web Worker",
    by: "wasm_builder",
    score: 178,
    time: nowSec - 7200,
    descendants: 27,
    url: "https://web.dev/articles/workers-overview",
    kids: [],
  },
  41005: {
    id: 41005,
    type: "story",
    title: "Ask HN: What server-driven HTML over WebSockets patterns work best at scale?",
    by: "realtime_arch",
    score: 145,
    time: nowSec - 9000,
    descendants: 63,
    text: "Curious what teams have found works best for real-time dashboards and collaborative rooms.",
    kids: [42001],
  },
  41006: {
    id: 41006,
    type: "story",
    title: "BroadcastChannelPubSub for Cross-Tab Real-Time State Synchronization",
    by: "web_platform",
    score: 112,
    time: nowSec - 10800,
    descendants: 19,
    url: "https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API",
    kids: [],
  },
  42001: {
    id: 42001,
    type: "comment",
    by: "elixir_alchemist",
    time: nowSec - 1200,
    text: "Matching Phoenix LiveView 1.2.18 wire format down to keyed km moves and binary V2 uploads is impressive.<p>Being able to run the exact same TSX LiveViews in Node, Bun, Deno, or a browser Web Worker is wild.",
    kids: [42010],
  },
  42002: {
    id: 42002,
    type: "comment",
    by: "ts_craftsman",
    time: nowSec - 900,
    text: "Build-time Shiki syntax highlighting plus static template pool deduplication keeps payloads tiny.",
    kids: [],
  },
  42003: {
    id: 42003,
    type: "comment",
    by: "browser_storage",
    time: nowSec - 2400,
    text: "OPFS SAHPool solves the biggest deployment headache on static hosts like GitHub Pages.",
    kids: [],
  },
  42010: {
    id: 42010,
    type: "comment",
    by: "floodfx",
    time: nowSec - 600,
    text: "Thanks! Every single wire frame is differentially tested against Phoenix LiveView 1.2.18.",
    kids: [],
  },
};

export const WIKI_MOCK_EVENTS = [
  {
    id: 99001,
    wiki: "enwiki",
    server_name: "en.wikipedia.org",
    title: "WebAssembly",
    title_url: "https://en.wikipedia.org/wiki/WebAssembly",
    user: "AdaLovelace",
    bot: false,
    type: "edit",
    minor: false,
    length: { old: 41200, new: 41580 },
    comment: "Updated browser worker support section with 2026 citations",
    timestamp: nowSec - 4,
  },
  {
    id: 99002,
    wiki: "wikidatawiki",
    server_name: "www.wikidata.org",
    title: "Q42",
    title_url: "https://www.wikidata.org/wiki/Q42",
    user: "KrBot",
    bot: true,
    type: "edit",
    minor: true,
    length: { old: 18900, new: 19020 },
    comment: "/* wbsetclaim-update:2||1 */ Automated authority reference sync",
    timestamp: nowSec - 3,
  },
  {
    id: 99003,
    wiki: "frwiki",
    server_name: "fr.wikipedia.org",
    title: "TypeScript",
    title_url: "https://fr.wikipedia.org/wiki/TypeScript",
    user: "CamilleDev",
    bot: false,
    type: "edit",
    minor: false,
    length: { old: 22100, new: 22410 },
    comment: "Ajout des exemples JSX et typage strict",
    timestamp: nowSec - 2,
  },
  {
    id: 99004,
    wiki: "dewiki",
    server_name: "de.wikipedia.org",
    title: "SQLite",
    title_url: "https://de.wikipedia.org/wiki/SQLite",
    user: "KlausDB",
    bot: false,
    type: "edit",
    minor: false,
    length: { old: 35600, new: 35510 },
    comment: "Kleine Korrektur im Abschnitt WebAssembly",
    timestamp: nowSec - 1,
  },
  {
    id: 99005,
    wiki: "commonswiki",
    server_name: "commons.wikimedia.org",
    title: "File:Realtime_architecture.svg",
    title_url: "https://commons.wikimedia.org/wiki/File:Realtime_architecture.svg",
    user: "CommonsDelinkerBot",
    bot: true,
    type: "categorize",
    minor: true,
    length: { old: 1200, new: 1280 },
    comment: "Added Category:Software architecture diagrams",
    timestamp: nowSec,
  },
  {
    id: 99006,
    wiki: "enwiki",
    server_name: "en.wikipedia.org",
    title: "Phoenix (web framework)",
    title_url: "https://en.wikipedia.org/wiki/Phoenix_(web_framework)",
    user: "GraceHopper",
    bot: false,
    type: "edit",
    minor: false,
    length: { old: 15800, new: 16240 },
    comment: "Added LiveView 1.2 keyed diffing overview",
    timestamp: nowSec,
  },
];

function makeProductSvgDataUrl(label, bgA, bgB, accent) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgA}"/><stop offset="100%" stop-color="${bgB}"/></linearGradient></defs>
    <rect width="600" height="600" rx="28" fill="url(#g)"/>
    <circle cx="300" cy="255" r="115" fill="${accent}" fill-opacity="0.18"/>
    <rect x="210" y="185" width="180" height="150" rx="24" fill="${accent}" fill-opacity="0.85"/>
    <text x="300" y="425" font-family="system-ui,sans-serif" font-size="30" font-weight="700" fill="#f8fafc" text-anchor="middle">${label}</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

const SHOP_PRODUCTS = [
  {
    id: "gid://shopify/Product/101",
    handle: "teal-merino-hoodie",
    title: "Teal Merino Pullover Hoodie",
    description:
      "Breathable heavyweight merino fleece engineered for late-night deploys and crisp mornings.",
    productType: "Hoodies",
    vendor: "LiveView Supply",
    tags: ["featured", "unisex", "apparel"],
    availableForSale: true,
    featuredImage: {
      url: makeProductSvgDataUrl("Merino Hoodie", "#0f172a", "#134e4a", "#0cafba"),
      altText: "Teal Merino Pullover Hoodie",
    },
    priceRange: {
      minVariantPrice: { amount: "88.00", currencyCode: "USD" },
      maxVariantPrice: { amount: "94.00", currencyCode: "USD" },
    },
    options: [
      { name: "Size", values: ["S", "M", "L"] },
      { name: "Color", values: ["Teal", "Slate"] },
    ],
    variants: {
      edges: [
        {
          node: {
            id: "gid://shopify/ProductVariant/1011",
            title: "S / Teal",
            availableForSale: true,
            price: { amount: "88.00", currencyCode: "USD" },
            compareAtPrice: { amount: "110.00", currencyCode: "USD" },
            selectedOptions: [
              { name: "Size", value: "S" },
              { name: "Color", value: "Teal" },
            ],
          },
        },
        {
          node: {
            id: "gid://shopify/ProductVariant/1012",
            title: "M / Teal",
            availableForSale: true,
            price: { amount: "88.00", currencyCode: "USD" },
            compareAtPrice: { amount: "110.00", currencyCode: "USD" },
            selectedOptions: [
              { name: "Size", value: "M" },
              { name: "Color", value: "Teal" },
            ],
          },
        },
        {
          node: {
            id: "gid://shopify/ProductVariant/1013",
            title: "L / Slate",
            availableForSale: true,
            price: { amount: "94.00", currencyCode: "USD" },
            compareAtPrice: null,
            selectedOptions: [
              { name: "Size", value: "L" },
              { name: "Color", value: "Slate" },
            ],
          },
        },
      ],
    },
  },
  {
    id: "gid://shopify/Product/102",
    handle: "slate-field-jacket",
    title: "Slate Technical Field Jacket",
    description: "Water-repellent 3-layer shell with taped seams and hidden passport pocket.",
    productType: "Outerwear",
    vendor: "LiveView Supply",
    tags: ["men", "outerwear"],
    availableForSale: true,
    featuredImage: {
      url: makeProductSvgDataUrl("Field Jacket", "#1e293b", "#0f172a", "#38bdf8"),
      altText: "Slate Technical Field Jacket",
    },
    priceRange: {
      minVariantPrice: { amount: "165.00", currencyCode: "USD" },
      maxVariantPrice: { amount: "165.00", currencyCode: "USD" },
    },
    options: [{ name: "Size", values: ["M", "L", "XL"] }],
    variants: {
      edges: [
        {
          node: {
            id: "gid://shopify/ProductVariant/1021",
            title: "M",
            availableForSale: true,
            price: { amount: "165.00", currencyCode: "USD" },
            selectedOptions: [{ name: "Size", value: "M" }],
          },
        },
        {
          node: {
            id: "gid://shopify/ProductVariant/1022",
            title: "L",
            availableForSale: true,
            price: { amount: "165.00", currencyCode: "USD" },
            selectedOptions: [{ name: "Size", value: "L" }],
          },
        },
      ],
    },
  },
  {
    id: "gid://shopify/Product/103",
    handle: "studio-canvas-tote",
    title: "Studio Waxed Canvas Tote",
    description: "18oz waxed duck canvas carryall with padded 16-inch laptop sleeve.",
    productType: "Accessories",
    vendor: "LiveView Supply",
    tags: ["women", "unisex", "accessories"],
    availableForSale: true,
    featuredImage: {
      url: makeProductSvgDataUrl("Canvas Tote", "#0e7490", "#164e63", "#2dd4bf"),
      altText: "Studio Waxed Canvas Tote",
    },
    priceRange: {
      minVariantPrice: { amount: "54.00", currencyCode: "USD" },
      maxVariantPrice: { amount: "54.00", currencyCode: "USD" },
    },
    options: [{ name: "Color", values: ["Charcoal", "Seafoam"] }],
    variants: {
      edges: [
        {
          node: {
            id: "gid://shopify/ProductVariant/1031",
            title: "Charcoal",
            availableForSale: true,
            price: { amount: "54.00", currencyCode: "USD" },
            selectedOptions: [{ name: "Color", value: "Charcoal" }],
          },
        },
        {
          node: {
            id: "gid://shopify/ProductVariant/1032",
            title: "Seafoam",
            availableForSale: true,
            price: { amount: "54.00", currencyCode: "USD" },
            selectedOptions: [{ name: "Color", value: "Seafoam" }],
          },
        },
      ],
    },
  },
  {
    id: "gid://shopify/Product/104",
    handle: "ceramic-pour-over-mug",
    title: "Matte Ceramic Pour-Over Mug",
    description: "Hand-glazed stoneware mug tuned for 12oz single-origin brews.",
    productType: "Drinkware",
    vendor: "LiveView Supply",
    tags: ["featured", "accessories"],
    availableForSale: true,
    featuredImage: {
      url: makeProductSvgDataUrl("Ceramic Mug", "#334155", "#0f172a", "#0cafba"),
      altText: "Matte Ceramic Pour-Over Mug",
    },
    priceRange: {
      minVariantPrice: { amount: "28.00", currencyCode: "USD" },
      maxVariantPrice: { amount: "28.00", currencyCode: "USD" },
    },
    options: [{ name: "Finish", values: ["Obsidian", "Teal Glaze"] }],
    variants: {
      edges: [
        {
          node: {
            id: "gid://shopify/ProductVariant/1041",
            title: "Obsidian",
            availableForSale: true,
            price: { amount: "28.00", currencyCode: "USD" },
            selectedOptions: [{ name: "Finish", value: "Obsidian" }],
          },
        },
      ],
    },
  },
];

const SHOP_COLLECTIONS = [
  {
    id: "gid://shopify/Collection/1",
    handle: "featured",
    title: "Featured",
    description: "Signature gear",
  },
  {
    id: "gid://shopify/Collection/2",
    handle: "men",
    title: "Men",
    description: "Menswear essentials",
  },
  {
    id: "gid://shopify/Collection/3",
    handle: "women",
    title: "Women",
    description: "Womenswear essentials",
  },
  {
    id: "gid://shopify/Collection/4",
    handle: "unisex",
    title: "Unisex",
    description: "Everyday studio pieces",
  },
];

export function buildMockShopGraphQlResponse(requestBody) {
  let parsed = {};
  try {
    parsed = typeof requestBody === "string" ? JSON.parse(requestBody) : requestBody ?? {};
  } catch {
    parsed = {};
  }
  const handle = parsed?.variables?.handle;
  const collections = { edges: SHOP_COLLECTIONS.map((node) => ({ node })) };

  if (handle) {
    const matchedCollection = SHOP_COLLECTIONS.find((c) => c.handle === handle);
    const filteredProducts = SHOP_PRODUCTS.filter((p) => p.tags.includes(handle));
    return {
      data: {
        collections,
        collection: matchedCollection
          ? {
              ...matchedCollection,
              products: {
                edges: (filteredProducts.length > 0 ? filteredProducts : SHOP_PRODUCTS).map(
                  (node) => ({ node })
                ),
              },
            }
          : null,
      },
    };
  }

  return {
    data: {
      collections,
      products: {
        edges: SHOP_PRODUCTS.map((node) => ({ node })),
      },
    },
  };
}

export function buildWikiSseBody() {
  const lines = ["retry: 60000", ""];
  for (const ev of WIKI_MOCK_EVENTS) {
    lines.push(`data: ${JSON.stringify(ev)}`, "");
  }
  return `${lines.join("\n")}\n`;
}

export function resolveHnMockJson(urlStr) {
  const url = new URL(urlStr);
  const path = url.pathname;
  if (path.endsWith("/topstories.json")) return HN_MOCK_STORIES.top;
  if (path.endsWith("/newstories.json")) return HN_MOCK_STORIES.new;
  if (path.endsWith("/beststories.json")) return HN_MOCK_STORIES.best;
  if (path.endsWith("/askstories.json")) return HN_MOCK_STORIES.ask;
  if (path.endsWith("/showstories.json")) return HN_MOCK_STORIES.show;
  if (path.endsWith("/updates.json")) return { items: [41001, 41002], profiles: ["floodfx"] };
  const itemMatch = /\/item\/(\d+)\.json$/.exec(path);
  if (itemMatch) {
    return HN_MOCK_ITEMS[Number(itemMatch[1])] ?? null;
  }
  return null;
}

/**
 * Installs Playwright `context.route(...)` interceptors for external showcase APIs
 * (works for both page requests and Web Worker requests in Chromium).
 */
export async function installPlaywrightApiMocks(
  context,
  state = { failShop: false, failHn: false }
) {
  await context.route("https://hacker-news.firebaseio.com/**", async (route) => {
    const req = route.request();
    const url = req.url();
    if (state.failHn) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Service Unavailable" }),
      });
      return;
    }
    const accept = (req.headers()["accept"] ?? "").toLowerCase();
    if (url.endsWith("/updates.json") && accept.includes("text/event-stream")) {
      await route.fulfill({
        status: 200,
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache",
          "access-control-allow-origin": "*",
        },
        body: `retry: 60000\n\nevent: put\ndata: ${JSON.stringify({
          path: "/",
          data: { items: [41001, 41002] },
        })}\n\n`,
      });
      return;
    }
    const payload = resolveHnMockJson(url);
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "access-control-allow-origin": "*",
      },
      body: JSON.stringify(payload),
    });
  });

  await context.route("https://stream.wikimedia.org/**", async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache",
        "access-control-allow-origin": "*",
      },
      body: buildWikiSseBody(),
    });
  });

  await context.route("https://mock.shop/**", async (route) => {
    if (state.failShop) {
      await route.fulfill({
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
        },
        body: JSON.stringify({ errors: [{ message: "mock.shop temporarily unavailable" }] }),
      });
      return;
    }
    const body = buildMockShopGraphQlResponse(route.request().postData() ?? "{}");
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "access-control-allow-origin": "*",
      },
      body: JSON.stringify(body),
    });
  });
}

/**
 * Installs a Node-side `globalThis.fetch` interceptor for `smoke-browser.mjs`
 * (where LiveViews run inside the Node process).
 */
export function installNodeFetchMocks(state = { failShop: false, failHn: false }) {
  const originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, init) => {
    const urlStr =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (urlStr.startsWith("https://hacker-news.firebaseio.com/")) {
      if (state.failHn) {
        return new Response(JSON.stringify({ error: "Service Unavailable" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        });
      }
      const payload = resolveHnMockJson(urlStr);
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (urlStr.startsWith("https://stream.wikimedia.org/")) {
      const sseText = buildWikiSseBody();
      const encoder = new TextEncoder();
      let closed = false;
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(sseText));
          const signal = init?.signal;
          if (signal) {
            signal.addEventListener(
              "abort",
              () => {
                if (!closed) {
                  closed = true;
                  try {
                    controller.close();
                  } catch {
                    // ignore
                  }
                }
              },
              { once: true }
            );
          }
        },
        cancel() {
          closed = true;
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
      });
    }

    if (urlStr.startsWith("https://mock.shop/")) {
      if (state.failShop) {
        return new Response(
          JSON.stringify({ errors: [{ message: "mock.shop temporarily unavailable" }] }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      const rawBody = typeof init?.body === "string" ? init.body : "{}";
      return new Response(JSON.stringify(buildMockShopGraphQlResponse(rawBody)), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    return originalFetch(input, init);
  };

  return () => {
    globalThis.fetch = originalFetch;
  };
}
