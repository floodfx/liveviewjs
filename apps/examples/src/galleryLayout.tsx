import { createLiveView, Link, safe, type LayoutComponent } from "liveviewjs";
import {
  getBundledTsxSources,
  normalizeBasePath,
  resolveTsxSourceForPath,
  stripBasePath,
  withBasePath,
  type TsxSourcesMap,
} from "./galleryBasePath";

export interface GalleryCard {
  path: string;
  title: string;
  summary: string;
  badge?: string;
}

export interface ShowcaseAppCard extends GalleryCard {
  category: string;
  highlights: readonly string[];
}

export interface PatternGroup {
  id: string;
  title: string;
  description: string;
  cards: readonly GalleryCard[];
}

/**
 * Tier 1 Flagship Showcase Apps — end-to-end real-time applications built with LiveViewJS.
 */
export const SHOWCASE_APPS: readonly ShowcaseAppCard[] = [
  {
    path: "/showcase/agent-chat",
    title: "AI Agent Chat Studio",
    category: "AI & Streaming",
    summary:
      "Streaming LLM assistant with human-in-the-loop tool approvals, cancellation, Instant Demo, OpenRouter BYOK, and WebGPU mode.",
    highlights: ["startAsync", "Tool Approval", "PubSub"],
  },
  {
    path: "/showcase/presence-room",
    title: "Multiplayer Presence Arena",
    category: "Multiplayer",
    summary:
      "Live presence roster, typing indicators, workspace cards, reactions, and one-click + Add Client View peer iframes.",
    highlights: ["PubSub", "Presence Diffs", "Multi-Client"],
  },
  {
    path: "/showcase/hacker-news",
    title: "HackerNews Live",
    category: "Live Feed",
    summary:
      "Real-time Firebase HN feed with URL-synced tabs, keyed rank movement diffs, inline search, and lazy comment threads.",
    highlights: ["Keyed km Diffs", "assignAsync", "pushPatch"],
  },
  {
    path: "/showcase/live-dashboard",
    title: "Wikipedia Firehose",
    category: "Telemetry",
    summary:
      "Live Wikimedia EventStreams SSE ingestion with O(1) bounded DOM streams, bot filter, pause/resume, and SVG sparkline.",
    highlights: ["Streams", "Live SSE", "SVG Telemetry"],
  },
  {
    path: "/showcase/shop",
    title: "Shopify Storefront",
    category: "E-Commerce",
    summary:
      "Live mock.shop GraphQL storefront with collection filters, quick-view variants, slide-over cart drawer, and Zod checkout.",
    highlights: ["GraphQL", "assignAsync", "Zod Checkout"],
  },
  {
    path: "/showcase/sqlite-studio",
    title: "SQLite Query Notebook",
    category: "Data Tools",
    summary:
      "Interactive SQL editor running real SQLite WASM in the browser with preset queries, inline row editing, charts, and CSV upload.",
    highlights: ["SQLite WASM", "CSV Uploads", "Keyed Rows"],
  },
  {
    path: "/showcase/todos",
    title: "TodoMVC",
    category: "Productivity",
    summary:
      "Classic TodoMVC with URL-synced filter tabs, keyed priority sorting, inline editing, and OPFS SQLite WASM persistence.",
    highlights: ["SQLite OPFS", "Keyed Sort", "pushPatch"],
  },
];

export const PATTERN_GROUPS: readonly PatternGroup[] = [
  {
    id: "reactivity",
    title: "Core Reactivity & Interactive Widgets",
    description: "Server-driven state, keyboard events, timers, CRUD lists, and LiveComponents.",
    cards: [
      {
        path: "/counter",
        title: "Counter",
        summary: "Reactive assigns, typed events, and internal info messages.",
        badge: "State",
      },
      {
        path: "/checklist",
        title: "Checklist",
        summary:
          "Full CRUD task list with add, toggle, inline edit, delete, filter tabs, and clear completed.",
        badge: "CRUD",
      },
      {
        path: "/volume",
        title: "Volume Control",
        summary:
          "Segmented level meter with phx-window-keydown ArrowUp/ArrowDown/Mute shortcuts and presets.",
        badge: "Keyboard",
      },
      {
        path: "/countdown",
        title: "Countdown Timer",
        summary:
          "Server-driven 1s interval ticks, start/pause/reset controls, presets, and clean unmount.",
        badge: "Timers",
      },
      {
        path: "/components",
        title: "LiveComponents",
        summary:
          "Stateless TSX components plus stateful LiveComponents with preload and sendUpdate.",
        badge: "Components",
      },
    ],
  },
  {
    id: "forms-search",
    title: "Forms, Search & Generators",
    description: "Typed Zod validation, repeating field arrays, debounced search, and live SVG.",
    cards: [
      {
        path: "/forms",
        title: "Form Validation",
        summary: "Typed Zod form validation, error tags, and automatic form recovery.",
        badge: "Zod",
      },
      {
        path: "/dynamic-form",
        title: "Dynamic Invoice Form",
        summary:
          "Add/remove repeating line items with per-row validation, live subtotal/tax calculation, and JSON preview.",
        badge: "Nested Form",
      },
      {
        path: "/autocomplete",
        title: "Airport Autocomplete",
        summary:
          "Server-side debounced search across 60+ airports with ARIA combobox keyboard navigation.",
        badge: "Debounce",
      },
      {
        path: "/qr-code",
        title: "Live QR Code",
        summary:
          "Pure-TypeScript SVG QR matrix encoder with real-time input, ECC levels, colors, and SVG download.",
        badge: "Live SVG",
      },
    ],
  },
  {
    id: "data-routing",
    title: "Data, Navigation & Layouts",
    description: "URL-synced sorting, keyed km diffs, live patching, flash banners, and layouts.",
    cards: [
      {
        path: "/table",
        title: "Sortable & Filterable Table",
        summary:
          "URL-synced pushPatch sorting, category/search filters, pagination, and keyed km row diffs.",
        badge: "Keyed km",
      },
      {
        path: "/navigation",
        title: "Navigation & Flash",
        summary: "In-place patch, live navigate, page title updates, and flash banners.",
        badge: "Navigation",
      },
      {
        path: "/router-layouts/guides/quickstart?mode=compact",
        title: "Typed Routing & Layouts",
        summary: "File-convention dynamic parameters inside cascading _layout.tsx shells.",
        badge: "Routing",
      },
      {
        path: "/streams",
        title: "Streams",
        summary: "O(1) server-memory DOM streams with prepend, append, delete, and reset.",
        badge: "Streams",
      },
    ],
  },
  {
    id: "realtime-interop",
    title: "Async, JS Commands & Client Hooks",
    description: "Non-blocking async assigns, instant JS transitions, and bidirectional hooks.",
    cards: [
      {
        path: "/async",
        title: "Async Operations",
        summary: "Non-blocking assignAsync, startAsync, cancellation, and <AsyncResult>.",
        badge: "Async",
      },
      {
        path: "/js-commands",
        title: "JS Commands",
        summary:
          "Instant client-side DOM transitions, focus management, and server push composition.",
        badge: "JS API",
      },
      {
        path: "/hooks",
        title: "Client Hooks",
        summary: "Strongly typed defineHooks(), server pushEvent(), and hook lifecycle interop.",
        badge: "Hooks",
      },
      {
        path: "/map",
        title: "Interactive Map Hook",
        summary:
          "Bidirectional SVG world map hook with server-synced pin drops, pan/zoom, and sidebar selection.",
        badge: "Map Hook",
      },
    ],
  },
  {
    id: "production",
    title: "Uploads, PubSub & Production",
    description: "Binary chunked uploads, multi-client PubSub, and stale static asset detection.",
    cards: [
      {
        path: "/uploads",
        title: "File Uploads",
        summary:
          "Chunked uploads with <LiveFileInput>, <LiveImgPreview>, and SQLite WASM persistence.",
        badge: "Uploads",
      },
      {
        path: "/pubsub",
        title: "PubSub",
        summary: "Multi-client broadcasts, self-messaging, and topic unsubscribe.",
        badge: "PubSub",
      },
      {
        path: "/static-tracking",
        title: "Tracked Static Assets",
        summary: "Detect stale client assets across reconnects with staticChanged().",
        badge: "Deploy",
      },
    ],
  },
];

export const GALLERY_CARDS: readonly GalleryCard[] = PATTERN_GROUPS.flatMap((group) => group.cards);

export interface CreateGalleryLayoutOptions {
  basePath?: string;
  tsxSources?: TsxSourcesMap;
}

export function createGalleryLayout(options: CreateGalleryLayoutOptions = {}): LayoutComponent {
  const normalizedBase = normalizeBasePath(options.basePath);
  const homeHref = withBasePath(normalizedBase, "/");
  const sources = options.tsxSources ?? getBundledTsxSources();

  return ({ children, url }) => {
    const pathname = url?.pathname ?? homeHref;
    const relativePath = stripBasePath(normalizedBase, pathname);
    const sourceEntry = resolveTsxSourceForPath(normalizedBase, pathname, sources);
    const isServerEmbed = url?.searchParams.get("embed") === "1";

    // Build standalone href preserving query parameters other than embed=1
    let standaloneHref = withBasePath(normalizedBase, relativePath);
    if (url) {
      const standaloneParams = new URLSearchParams(url.searchParams);
      standaloneParams.delete("embed");
      const qs = standaloneParams.toString();
      if (qs) {
        standaloneHref = `${standaloneHref}?${qs}`;
      }
    }

    return (
      <div
        id="examples-gallery-shell"
        class={isServerEmbed ? "min-h-screen is-embed-shell" : "min-h-screen"}>
        <header
          class={
            isServerEmbed
              ? "gallery-header hidden sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/95 px-6 py-3 text-white backdrop-blur"
              : "gallery-header sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/95 px-6 py-3 text-white backdrop-blur"
          }>
          <div class="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <Link
              id="gallery-home-link"
              navigate={homeHref}
              class="flex items-center gap-3 text-white no-underline transition hover:opacity-90">
              <span class="font-display text-xl tracking-wide text-brand">
                <span class="font-semibold">LiveView</span>
                <span class="font-thin">JS</span>
              </span>
              <span class="hidden border-l border-slate-700 pl-3 text-xs font-medium tracking-wide text-slate-300 sm:inline">
                TSX Examples Gallery
              </span>
            </Link>
            <span class="rounded-full border border-slate-800 bg-slate-900 px-3 py-0.5 font-mono text-xs text-slate-300">
              {pathname}
            </span>
          </div>
        </header>
        <div class="gallery-content mx-auto my-7 max-w-5xl px-6">
          {sourceEntry ? (
            <div
              id="gallery-view-tabs"
              phx-update="ignore"
              class="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Demo view mode"
                class="inline-flex rounded-lg border border-slate-200 bg-slate-200/70 p-1">
                <button
                  id="tab-live-demo"
                  type="button"
                  role="tab"
                  aria-selected="true"
                  data-gallery-tab="live"
                  class="gallery-tab is-active rounded-md border-0 bg-transparent px-3 py-1 text-xs font-semibold text-slate-700 shadow-none">
                  Live Demo
                </button>
                <button
                  id="tab-tsx-source"
                  type="button"
                  role="tab"
                  aria-selected="false"
                  data-gallery-tab="source"
                  class="gallery-tab rounded-md border-0 bg-transparent px-3 py-1 text-xs font-semibold text-slate-700 shadow-none">
                  TSX Source ({sourceEntry.filename})
                </button>
              </div>
              <a
                id="gallery-standalone-link"
                href={standaloneHref}
                target="_blank"
                rel="noopener noreferrer"
                class="embed-only-link items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-brand-dark no-underline transition hover:border-brand hover:bg-teal-50/50">
                Open standalone ↗
              </a>
            </div>
          ) : null}
          <div class="gallery-live-panel">{children}</div>
          {sourceEntry ? (
            <div
              id="tsx-source-panel"
              phx-update="ignore"
              class="gallery-source-panel overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1117] text-slate-100 shadow-sm">
              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#161b22] px-4 py-2.5">
                <div class="flex items-center gap-2.5">
                  <span class="font-mono text-xs font-semibold text-brand">
                    {sourceEntry.filename}
                  </span>
                  <span class="rounded-full border border-slate-700/80 bg-slate-800/80 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                    TSX LiveView
                  </span>
                </div>
                <button
                  id="copy-tsx-btn"
                  type="button"
                  data-raw-source={sourceEntry.source}
                  aria-label={`Copy ${sourceEntry.filename} source`}>
                  <span data-copy-label="true">Copy TSX</span>
                </button>
              </div>
              {sourceEntry.highlightedHtml ? (
                safe(sourceEntry.highlightedHtml)
              ) : (
                <pre class="shiki m-0 max-h-[68vh] overflow-auto p-4 font-mono text-[13px] leading-relaxed text-slate-100">
                  <code>{sourceEntry.source}</code>
                </pre>
              )}
            </div>
          ) : null}
        </div>
      </div>
    );
  };
}

export const GalleryLayout: LayoutComponent = createGalleryLayout();

export function createGalleryIndexLiveView(basePath: string = "") {
  const normalizedBase = normalizeBasePath(basePath);
  return createLiveView({
    mount(socket) {
      socket.pageTitle("Examples Gallery");
    },
    render() {
      return (
        <main id="gallery-index" class="space-y-8">
          <section class="rounded-2xl border border-slate-200/90 bg-white px-6 py-6 shadow-xs">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="mb-1.5 text-2xl font-bold tracking-tight text-slate-900">
                  <span class="text-brand">LiveViewJS</span> Examples Gallery
                </h1>
                <p class="m-0 text-sm text-slate-600">
                  Explore interactive server-rendered TSX LiveViews with build-time syntax
                  highlighting and zero-host WASM support.
                </p>
              </div>
              <span class="inline-flex items-center rounded-full border border-brand/25 bg-teal-50 px-3 py-1 font-mono text-xs font-semibold text-brand-dark">
                {SHOWCASE_APPS.length + GALLERY_CARDS.length} Live Demos
              </span>
            </div>
          </section>

          {SHOWCASE_APPS.length > 0 ? (
            <section id="gallery-showcase-section" class="space-y-4">
              <div class="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200/80 pb-2">
                <div>
                  <h2 class="mb-0.5 text-lg font-semibold text-slate-900">
                    Flagship Showcase Apps
                  </h2>
                  <p class="m-0 text-sm text-slate-600">
                    End-to-end real-time applications combining LiveComponents, streams, async
                    assigns, SQLite WASM, and PubSub.
                  </p>
                </div>
                <span class="rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-dark">
                  {SHOWCASE_APPS.length} Flagship Apps
                </span>
              </div>
              <div
                id="gallery-showcase-grid"
                class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {SHOWCASE_APPS.map((app) => (
                  <article class="gallery-showcase-card group flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-brand hover:shadow-md">
                    <div>
                      <div class="mb-2 flex items-center justify-between gap-2">
                        <span class="rounded-full border border-brand/20 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-dark">
                          {app.category}
                        </span>
                      </div>
                      <h3 class="mb-1.5 text-base font-semibold">
                        <Link
                          navigate={withBasePath(normalizedBase, app.path)}
                          class="text-slate-900 no-underline transition group-hover:text-brand-dark group-hover:underline">
                          {app.title}
                        </Link>
                      </h3>
                      <p class="m-0 text-sm leading-relaxed text-slate-600">{app.summary}</p>
                    </div>
                    {app.highlights.length > 0 ? (
                      <div class="mt-4 flex flex-wrap gap-1.5 pt-3 border-t border-slate-100">
                        {app.highlights.map((tag) => (
                          <span class="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 transition group-hover:bg-teal-50/80 group-hover:text-brand-dark">
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <section id="gallery-grid" class="space-y-7">
            {PATTERN_GROUPS.map((group) => (
              <div id={`pattern-group-${group.id}`} class="space-y-3">
                <div class="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200/80 pb-2">
                  <h2 class="mb-0 text-base font-semibold text-slate-900">{group.title}</h2>
                  <p class="m-0 text-xs text-slate-500">{group.description}</p>
                </div>
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {group.cards.map((card) => (
                    <article class="gallery-card group rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-brand hover:shadow-md">
                      <div class="mb-2 flex items-center justify-between gap-2">
                        <h3 class="m-0 text-base font-semibold">
                          <Link
                            navigate={withBasePath(normalizedBase, card.path)}
                            class="text-brand-dark no-underline transition group-hover:text-brand group-hover:underline">
                            {card.title}
                          </Link>
                        </h3>
                        {card.badge ? (
                          <span class="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 transition group-hover:bg-teal-50 group-hover:text-brand-dark">
                            {card.badge}
                          </span>
                        ) : null}
                      </div>
                      <p class="m-0 text-sm leading-relaxed text-slate-600">{card.summary}</p>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </section>
        </main>
      );
    },
  });
}

export const galleryIndexLiveView = createGalleryIndexLiveView();

export function createWorkspaceSummaryLiveView(basePath: string = "") {
  const normalizedBase = normalizeBasePath(basePath);
  const navigationHref = withBasePath(normalizedBase, "/navigation");
  return createLiveView({
    mount(socket) {
      socket.pageTitle("Workspace Summary");
    },
    render(_ctx, meta) {
      return (
        <main
          id="workspace-summary"
          class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1>Workspace Summary</h1>
          {meta.flash?.info && (
            <p
              id="summary-flash"
              class="mb-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-900">
              {meta.flash.info}
            </p>
          )}
          <Link
            navigate={navigationHref}
            class="inline-flex items-center text-sm font-medium text-brand-dark hover:text-brand hover:underline">
            Back to Navigation Demo
          </Link>
        </main>
      );
    },
  });
}

export const workspaceSummaryLiveView = createWorkspaceSummaryLiveView();
