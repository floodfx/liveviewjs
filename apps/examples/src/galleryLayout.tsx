import { createLiveView, Link, type LayoutComponent } from "liveviewjs";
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
}

export const GALLERY_CARDS: readonly GalleryCard[] = [
  {
    path: "/counter",
    title: "Counter",
    summary: "Reactive assigns, typed events, and internal info messages.",
  },
  {
    path: "/checklist",
    title: "Checklist",
    summary: "Interactive list state, toggles, and dynamic TSX rendering.",
  },
  {
    path: "/components",
    title: "LiveComponents",
    summary: "Stateless TSX components plus stateful LiveComponents with preload and sendUpdate.",
  },
  {
    path: "/forms",
    title: "Form Validation",
    summary: "Typed Zod form validation, error tags, and automatic form recovery.",
  },
  {
    path: "/navigation",
    title: "Navigation & Flash",
    summary: "In-place patch, live navigate, page title updates, and flash banners.",
  },
  {
    path: "/streams",
    title: "Streams",
    summary: "O(1) server-memory DOM streams with prepend, append, delete, and reset.",
  },
  {
    path: "/async",
    title: "Async Operations",
    summary: "Non-blocking assignAsync, startAsync, cancellation, and <AsyncResult>.",
  },
  {
    path: "/js-commands",
    title: "JS Commands",
    summary: "Instant client-side DOM transitions, focus management, and server push composition.",
  },
  {
    path: "/hooks",
    title: "Client Hooks",
    summary: "Strongly typed defineHooks(), server pushEvent(), and hook lifecycle interop.",
  },
  {
    path: "/uploads",
    title: "File Uploads",
    summary: "Chunked uploads with <LiveFileInput>, <LiveImgPreview>, and SQLite WASM persistence.",
  },
  {
    path: "/pubsub",
    title: "PubSub",
    summary: "Multi-client broadcasts, self-messaging, and topic unsubscribe.",
  },
  {
    path: "/static-tracking",
    title: "Tracked Static Assets",
    summary: "Detect stale client assets across reconnects with staticChanged().",
  },
  {
    path: "/router-layouts/guides/quickstart?mode=compact",
    title: "Typed Routing & Layouts",
    summary: "File-convention dynamic parameters inside cascading _layout.tsx shells.",
  },
];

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
        class={isServerEmbed ? "min-h-screen is-embed-shell" : "min-h-screen"}
      >
        <header
          class={
            isServerEmbed
              ? "gallery-header hidden sticky top-0 z-20 border-b border-slate-800 bg-slate-900 px-6 py-3.5 text-white"
              : "gallery-header sticky top-0 z-20 border-b border-slate-800 bg-slate-900 px-6 py-3.5 text-white"
          }
        >
          <div class="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <Link
              id="gallery-home-link"
              navigate={homeHref}
              class="text-base font-bold text-white no-underline transition hover:text-sky-300"
            >
              LiveViewJS TSX Examples Gallery
            </Link>
            <span class="rounded-full bg-slate-800 px-3 py-0.5 font-mono text-xs text-slate-300">
              {pathname}
            </span>
          </div>
        </header>
        <div class="gallery-content mx-auto my-7 max-w-5xl px-6">
          {sourceEntry ? (
            <div
              id="gallery-view-tabs"
              phx-update="ignore"
              class="mb-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div
                role="tablist"
                aria-label="Demo view mode"
                class="inline-flex rounded-lg border border-slate-200 bg-slate-200/70 p-1"
              >
                <button
                  id="tab-live-demo"
                  type="button"
                  role="tab"
                  aria-selected="true"
                  data-gallery-tab="live"
                  class="gallery-tab is-active rounded-md border-0 bg-transparent px-3 py-1 text-xs font-semibold text-slate-700 shadow-none"
                >
                  Live Demo
                </button>
                <button
                  id="tab-tsx-source"
                  type="button"
                  role="tab"
                  aria-selected="false"
                  data-gallery-tab="source"
                  class="gallery-tab rounded-md border-0 bg-transparent px-3 py-1 text-xs font-semibold text-slate-700 shadow-none"
                >
                  TSX Source ({sourceEntry.filename})
                </button>
              </div>
              <a
                id="gallery-standalone-link"
                href={standaloneHref}
                target="_blank"
                rel="noopener noreferrer"
                class="embed-only-link items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 no-underline transition hover:bg-slate-50"
              >
                Open standalone ↗
              </a>
            </div>
          ) : null}
          <div class="gallery-live-panel">{children}</div>
          {sourceEntry ? (
            <div
              id="tsx-source-panel"
              phx-update="ignore"
              class="gallery-source-panel overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 text-slate-100 shadow-sm"
            >
              <div class="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2.5">
                <span class="font-mono text-xs font-semibold text-sky-300">
                  {sourceEntry.filename}
                </span>
                <span class="font-mono text-xs text-slate-400">TSX LiveView</span>
              </div>
              <pre class="m-0 max-h-[68vh] overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-100">
                <code>{sourceEntry.source}</code>
              </pre>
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
        <main id="gallery-index">
          <h1>LiveViewJS Examples Gallery</h1>
          <p class="text-sm text-slate-600">
            Explore all 13 server-rendered TSX demos running live over WebSockets.
          </p>
          <div id="gallery-grid" class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {GALLERY_CARDS.map((card) => (
              <article class="gallery-card group rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md">
                <h2 class="mb-2 text-base font-semibold">
                  <Link
                    navigate={withBasePath(normalizedBase, card.path)}
                    class="text-blue-600 no-underline group-hover:text-blue-700 group-hover:underline"
                  >
                    {card.title}
                  </Link>
                </h2>
                <p class="m-0 text-sm text-slate-600">{card.summary}</p>
              </article>
            ))}
          </div>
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
        <main id="workspace-summary" class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1>Workspace Summary</h1>
          {meta.flash?.info && (
            <p
              id="summary-flash"
              class="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
            >
              {meta.flash.info}
            </p>
          )}
          <Link
            navigate={navigationHref}
            class="inline-flex items-center text-sm font-medium text-blue-600 hover:underline"
          >
            Back to Navigation Demo
          </Link>
        </main>
      );
    },
  });
}

export const workspaceSummaryLiveView = createWorkspaceSummaryLiveView();
