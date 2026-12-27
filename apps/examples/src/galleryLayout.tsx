import { createLiveView, Link, type LayoutComponent } from "liveviewjs";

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
    summary: "Chunked uploads with <LiveFileInput>, <LiveImgPreview>, and validation.",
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

export const GalleryLayout: LayoutComponent = ({ children, url }) => (
  <div id="examples-gallery-shell">
    <header class="gallery-header">
      <div class="gallery-header-inner">
        <Link id="gallery-home-link" navigate="/">
          LiveViewJS TSX Examples Gallery
        </Link>
        <span class="gallery-path">{url?.pathname ?? "/"}</span>
      </div>
    </header>
    <div class="gallery-content">{children}</div>
    <aside id="ws-wire-inspector" class="ws-inspector" phx-update="ignore" aria-label="Live WebSocket Wire Inspector">
      <div class="ws-inspector-bar">
        <div class="ws-inspector-title">
          <strong>Live WebSocket Wire Inspector</strong>
          <span id="ws-conn-status" class="ws-status ws-status-connecting">Connecting</span>
          <span id="ws-conn-url" class="ws-url">/live/websocket</span>
          <span class="ws-counter">
            Frames: <strong id="ws-frame-count">0</strong>
          </span>
        </div>
        <div class="ws-inspector-controls">
          <button id="ws-pause-btn" type="button">Pause</button>
          <button id="ws-clear-btn" type="button">Clear</button>
          <button id="ws-collapse-btn" type="button">Collapse</button>
        </div>
      </div>
      <div id="ws-inspector-body" class="ws-inspector-body">
        <ul id="ws-frame-list" class="ws-frame-list"></ul>
      </div>
    </aside>
  </div>
);

export const galleryIndexLiveView = createLiveView({
  mount(socket) {
    socket.pageTitle("Examples Gallery");
  },
  render() {
    return (
      <main id="gallery-index">
        <h1>LiveViewJS Examples Gallery</h1>
        <p>Explore all 13 server-rendered TSX demos running live over WebSockets.</p>
        <div id="gallery-grid" class="gallery-grid">
          {GALLERY_CARDS.map((card) => (
            <article class="gallery-card">
              <h2>
                <Link navigate={card.path}>{card.title}</Link>
              </h2>
              <p>{card.summary}</p>
            </article>
          ))}
        </div>
      </main>
    );
  },
});

export const workspaceSummaryLiveView = createLiveView({
  mount(socket) {
    socket.pageTitle("Workspace Summary");
  },
  render(_ctx, meta) {
    return (
      <main id="workspace-summary">
        <h1>Workspace Summary</h1>
        {meta.flash?.info && <p id="summary-flash">{meta.flash.info}</p>}
        <Link navigate="/navigation">Back to Navigation Demo</Link>
      </main>
    );
  },
});
