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
  label: string;
}

export interface ShowcaseAppCard extends GalleryCard {
  category: string;
}

export interface PatternGroup {
  id: string;
  title: string;
  cards: readonly GalleryCard[];
}

export const SHOWCASE_APPS: readonly ShowcaseAppCard[] = [
  { path: "/showcase/agent-chat", title: "Agent Chat", label: "Streaming", category: "Streaming" },
  {
    path: "/showcase/presence-room",
    title: "Presence Arena",
    label: "Multiplayer",
    category: "Multiplayer",
  },
  { path: "/showcase/hacker-news", title: "HackerNews", label: "Live feed", category: "Live feed" },
  {
    path: "/showcase/live-dashboard",
    title: "Wikipedia Firehose",
    label: "Streams",
    category: "Streams",
  },
  { path: "/showcase/shop", title: "Storefront", label: "GraphQL", category: "GraphQL" },
  { path: "/showcase/sqlite-studio", title: "SQLite Studio", label: "SQLite", category: "SQLite" },
  { path: "/showcase/todos", title: "TodoMVC", label: "OPFS", category: "OPFS" },
];

export const PATTERN_GROUPS: readonly PatternGroup[] = [
  {
    id: "reactivity",
    title: "Reactivity",
    cards: [
      { path: "/counter", title: "Counter", label: "State" },
      { path: "/checklist", title: "Checklist", label: "CRUD" },
      { path: "/volume", title: "Volume", label: "Keyboard" },
      { path: "/countdown", title: "Countdown", label: "Timer" },
      { path: "/components", title: "LiveComponents", label: "Components" },
    ],
  },
  {
    id: "forms-search",
    title: "Forms & Search",
    cards: [
      { path: "/forms", title: "Contact Form", label: "Zod" },
      { path: "/dynamic-form", title: "Invoice Builder", label: "Nested form" },
      { path: "/autocomplete", title: "Airports", label: "Typeahead" },
      { path: "/qr-code", title: "QR Code", label: "SVG" },
    ],
  },
  {
    id: "data-routing",
    title: "Data & Routing",
    cards: [
      { path: "/table", title: "Services Table", label: "URL sort" },
      { path: "/navigation", title: "Workspace", label: "Navigation" },
      {
        path: "/router-layouts/guides/quickstart?mode=compact",
        title: "Docs Shell",
        label: "Layouts",
      },
      { path: "/streams", title: "Activity Stream", label: "Streams" },
    ],
  },
  {
    id: "realtime-interop",
    title: "Async & Interop",
    cards: [
      { path: "/async", title: "Async Profile", label: "Async" },
      { path: "/js-commands", title: "Drawer", label: "JS commands" },
      { path: "/hooks", title: "Telemetry Hook", label: "Hooks" },
      { path: "/map", title: "World Map", label: "Canvas" },
    ],
  },
  {
    id: "production",
    title: "Production",
    cards: [
      { path: "/uploads", title: "File Uploads", label: "Uploads" },
      { path: "/pubsub", title: "PubSub Room", label: "PubSub" },
      { path: "/static-tracking", title: "Static Assets", label: "Deploy" },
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
              ? "gallery-header hidden sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/95 px-4 py-3 text-white backdrop-blur sm:px-6"
              : "gallery-header sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/95 px-4 py-3 text-white backdrop-blur sm:px-6"
          }>
          <div class="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <div class="flex items-center gap-4">
              <Link
                id="gallery-home-link"
                navigate={homeHref}
                class="flex items-center gap-3 text-white no-underline transition hover:opacity-90">
                <span class="font-display text-xl tracking-wide text-brand">
                  <span class="font-semibold">LiveView</span>
                  <span class="font-thin">JS</span>
                </span>
                <span class="hidden border-l border-slate-700 pl-3 text-xs font-medium tracking-wide text-slate-400 sm:inline">
                  Examples
                </span>
              </Link>
              <Link
                id="gallery-components-nav"
                navigate={withBasePath(normalizedBase, "/ui-components")}
                class="border-l border-slate-700 pl-3 text-xs font-medium text-slate-300 no-underline transition hover:text-white sm:pl-4">
                Components
              </Link>
              <Link
                id="gallery-ai-components-nav"
                navigate={withBasePath(normalizedBase, "/ai-components")}
                class="border-l border-slate-700 pl-3 text-xs font-medium text-slate-300 no-underline transition hover:text-white sm:pl-4">
                AI Elements
              </Link>
            </div>
            {relativePath !== "/" ? (
              <span class="hidden rounded-full border border-slate-800 bg-slate-900 px-2.5 py-0.5 font-mono text-xs text-slate-400 sm:inline-flex">
                {pathname}
              </span>
            ) : null}
          </div>
        </header>
        <div class="gallery-content mx-auto my-5 max-w-5xl px-4 sm:my-8 sm:px-6">
          {sourceEntry ? (
            <div
              id="gallery-view-tabs"
              phx-update="ignore"
              class="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Demo view mode"
                class="inline-flex rounded-lg border border-slate-200/80 bg-slate-200/60 p-0.5">
                <button
                  id="tab-live-demo"
                  type="button"
                  role="tab"
                  aria-selected="true"
                  data-gallery-tab="live"
                  class="gallery-tab is-active rounded-md border-0 bg-transparent px-3 py-1 text-xs font-semibold text-slate-700 shadow-none">
                  Live
                </button>
                <button
                  id="tab-tsx-source"
                  type="button"
                  role="tab"
                  aria-selected="false"
                  data-gallery-tab="source"
                  class="gallery-tab rounded-md border-0 bg-transparent px-3 py-1 text-xs font-semibold text-slate-700 shadow-none">
                  Source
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
                <span class="font-mono text-xs font-semibold text-brand">
                  {sourceEntry.filename}
                </span>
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
      socket.pageTitle("Examples");
    },
    render() {
      return (
        <main id="gallery-index" class="space-y-10">
          <div class="flex items-baseline justify-between gap-4">
            <h1 class="m-0 text-3xl font-bold tracking-tight text-slate-900">Examples</h1>
          </div>

          <section id="gallery-components-section" class="space-y-3">
            <h2 class="m-0 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              UI Components
            </h2>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <article
                id="gallery-components-card"
                class="gallery-components-card group rounded-xl border border-slate-200/90 bg-white transition hover:border-brand hover:shadow-sm">
                <Link
                  navigate={withBasePath(normalizedBase, "/ui-components")}
                  class="flex h-full flex-col justify-between gap-3 px-5 py-4 text-slate-900 no-underline">
                  <div class="min-w-0 space-y-1">
                    <div class="text-base font-semibold text-slate-900 transition group-hover:text-brand-dark">
                      Core UI Components
                    </div>
                    <p class="m-0 text-sm text-slate-500">
                      Buttons, forms, dialogs, tabs &amp; tables ·{" "}
                      <code class="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">
                        npx liveviewjs add --core
                      </code>
                    </p>
                  </div>
                  <span class="inline-flex w-fit shrink-0 whitespace-nowrap rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-brand-dark transition group-hover:bg-teal-100">
                    19 components →
                  </span>
                </Link>
              </article>
              <article
                id="gallery-ai-components-card"
                class="gallery-components-card group rounded-xl border border-slate-200/90 bg-white transition hover:border-brand hover:shadow-sm">
                <Link
                  navigate={withBasePath(normalizedBase, "/ai-components")}
                  class="flex h-full flex-col justify-between gap-3 px-5 py-4 text-slate-900 no-underline">
                  <div class="min-w-0 space-y-1">
                    <div class="text-base font-semibold text-slate-900 transition group-hover:text-brand-dark">
                      AI Agent Components
                    </div>
                    <p class="m-0 text-sm text-slate-500">
                      Chat, traces, tool calls, approvals &amp; plans ·{" "}
                      <code class="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">
                        npx liveviewjs add --ai
                      </code>
                    </p>
                  </div>
                  <span class="inline-flex w-fit shrink-0 whitespace-nowrap rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-brand-dark transition group-hover:bg-teal-100">
                    16 components →
                  </span>
                </Link>
              </article>
            </div>
          </section>

          {SHOWCASE_APPS.length > 0 ? (
            <section id="gallery-showcase-section" class="space-y-3">
              <h2 class="m-0 text-xs font-semibold tracking-wider text-slate-400 uppercase">
                Showcase
              </h2>
              <div
                id="gallery-showcase-grid"
                class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {SHOWCASE_APPS.map((app) => (
                  <article class="gallery-showcase-card group rounded-xl border border-slate-200/90 bg-white transition hover:border-brand hover:shadow-sm">
                    <Link
                      navigate={withBasePath(normalizedBase, app.path)}
                      class="flex items-center justify-between gap-3 px-4 py-3.5 text-slate-900 no-underline">
                      <span class="truncate text-sm font-semibold text-slate-900 transition group-hover:text-brand-dark">
                        {app.title}
                      </span>
                      <span class="shrink-0 whitespace-nowrap rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-dark">
                        {app.label}
                      </span>
                    </Link>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <section id="gallery-grid" class="space-y-8">
            {PATTERN_GROUPS.map((group) => (
              <div id={`pattern-group-${group.id}`} class="space-y-3">
                <h2 class="m-0 text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  {group.title}
                </h2>
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {group.cards.map((card) => (
                    <article class="gallery-card group rounded-xl border border-slate-200/90 bg-white transition hover:border-brand hover:shadow-sm">
                      <Link
                        navigate={withBasePath(normalizedBase, card.path)}
                        class="flex items-center justify-between gap-3 px-4 py-3.5 text-slate-900 no-underline">
                        <span class="truncate text-sm font-semibold text-slate-900 transition group-hover:text-brand-dark">
                          {card.title}
                        </span>
                        <span class="shrink-0 whitespace-nowrap text-xs font-medium text-slate-400 transition group-hover:text-brand-dark">
                          {card.label}
                        </span>
                      </Link>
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
            Back to Workspace
          </Link>
        </main>
      );
    },
  });
}

export const workspaceSummaryLiveView = createWorkspaceSummaryLiveView();
