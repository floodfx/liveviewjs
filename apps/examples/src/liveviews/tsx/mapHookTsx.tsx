import { createLiveView } from "liveviewjs";
import { mapDemoHooks, type MapHookPinPayload } from "./mapHookHooks";

export { mapDemoHooks };

export type MapPinCategory = "HQ" | "Edge POP" | "Region" | "Waypoint";

export interface MapPin extends MapHookPinPayload {
  category: MapPinCategory;
}

export interface MapHookContext {
  pins: MapPin[];
  selectedId: string | null;
  activeCategory: MapPinCategory;
  centerLat: number;
  centerLng: number;
  zoom: number;
  nextPinId: number;
  lastEventSummary: string;
}

export type MapHookEvents =
  | { type: "drop-pin"; lat: number; lng: number; label?: string }
  | { type: "select-pin"; id: string }
  | { type: "focus-pin"; id: string }
  | { type: "delete-pin"; id: string }
  | { type: "pan-viewport"; centerLat: number; centerLng: number; zoom?: number }
  | { type: "set-category"; category: MapPinCategory }
  | { type: "zoom"; delta: string }
  | { type: "reset-map" };

const CATEGORIES: readonly MapPinCategory[] = ["HQ", "Edge POP", "Region", "Waypoint"];

const CATEGORY_BADGE_CLASSES: Record<MapPinCategory, string> = {
  HQ: "border-brand/30 bg-teal-50 text-brand-dark",
  "Edge POP": "border-sky-200 bg-sky-50 text-sky-800",
  Region: "border-violet-200 bg-violet-50 text-violet-800",
  Waypoint: "border-amber-200 bg-amber-50 text-amber-800",
};

function createSeedPins(): MapPin[] {
  return [
    { id: "pin-1", label: "San Francisco", category: "HQ", lat: 37.77, lng: -122.42 },
    { id: "pin-2", label: "New York", category: "Edge POP", lat: 40.71, lng: -74.01 },
    { id: "pin-3", label: "London", category: "Region", lat: 51.51, lng: -0.13 },
    { id: "pin-4", label: "Tokyo", category: "Edge POP", lat: 35.68, lng: 139.69 },
  ];
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundCoord(val: number): number {
  return Math.round(val * 100) / 100;
}

export const tsxMapHookLiveView = createLiveView<MapHookContext, MapHookEvents>({
  mount(socket) {
    socket.assign({
      pins: createSeedPins(),
      selectedId: "pin-1",
      activeCategory: "Waypoint",
      centerLat: 24,
      centerLng: 0,
      zoom: 1,
      nextPinId: 5,
      lastEventSummary: "Click anywhere on the map to drop a pin, or drag to pan.",
    });
  },
  handleEvent(event, socket) {
    const ctx = socket.context;
    switch (event.type) {
      case "drop-pin": {
        const lat = roundCoord(clamp(Number(event.lat) || 0, -80, 80));
        const lng = roundCoord(clamp(Number(event.lng) || 0, -180, 180));
        const id = `pin-${ctx.nextPinId}`;
        const label =
          typeof event.label === "string" && event.label.trim().length > 0
            ? event.label.trim()
            : `${ctx.activeCategory} #${ctx.nextPinId}`;
        const pin: MapPin = { id, label, category: ctx.activeCategory, lat, lng };
        const pins = [...ctx.pins, pin];
        socket.assign({
          pins,
          selectedId: id,
          nextPinId: ctx.nextPinId + 1,
          lastEventSummary: `Hook dropped "${label}" at (${lat}°, ${lng}°)`,
        });
        socket.pushEvent({ type: "map:sync", pins, selectedId: id });
        socket.reply({ ack: `Saved ${label} (${lat}°, ${lng}°)` });
        break;
      }
      case "select-pin": {
        const pin = ctx.pins.find((p) => p.id === event.id);
        if (!pin) return;
        socket.assign({
          selectedId: pin.id,
          lastEventSummary: `Hook clicked pin "${pin.label}"`,
        });
        socket.reply({ ack: `Selected ${pin.label}` });
        break;
      }
      case "focus-pin": {
        const pin = ctx.pins.find((p) => p.id === event.id);
        if (!pin) return;
        const zoom = Math.max(ctx.zoom, 1.8);
        socket.assign({
          selectedId: pin.id,
          centerLat: pin.lat,
          centerLng: pin.lng,
          zoom,
          lastEventSummary: `Server focused "${pin.label}" via socket.pushEvent("map:focus")`,
        });
        socket.pushEvent({
          type: "map:focus",
          id: pin.id,
          label: pin.label,
          lat: pin.lat,
          lng: pin.lng,
          zoom,
        });
        break;
      }
      case "delete-pin": {
        const removed = ctx.pins.find((p) => p.id === event.id);
        const pins = ctx.pins.filter((p) => p.id !== event.id);
        const selectedId = ctx.selectedId === event.id ? pins[0]?.id ?? null : ctx.selectedId;
        socket.assign({
          pins,
          selectedId,
          lastEventSummary: removed ? `Removed "${removed.label}"` : ctx.lastEventSummary,
        });
        socket.pushEvent({ type: "map:sync", pins, selectedId });
        break;
      }
      case "pan-viewport": {
        const centerLat = roundCoord(clamp(Number(event.centerLat) || 0, -75, 75));
        const centerLng = roundCoord(clamp(Number(event.centerLng) || 0, -180, 180));
        const zoom =
          typeof event.zoom === "number" && Number.isFinite(event.zoom)
            ? Math.round(clamp(event.zoom, 1, 4) * 10) / 10
            : ctx.zoom;
        socket.assign({
          centerLat,
          centerLng,
          zoom,
          lastEventSummary: `Live pan (${centerLat}°, ${centerLng}°) at ${zoom.toFixed(1)}x`,
        });
        break;
      }
      case "set-category": {
        if (CATEGORIES.includes(event.category)) {
          socket.assign({
            activeCategory: event.category,
            lastEventSummary: `Next dropped pin category: ${event.category}`,
          });
        }
        break;
      }
      case "zoom": {
        const delta = Number.parseFloat(event.delta);
        if (!Number.isFinite(delta)) return;
        const zoom = Math.round(clamp(ctx.zoom + delta, 1, 4) * 10) / 10;
        socket.assign({
          zoom,
          lastEventSummary: `Server set zoom to ${zoom.toFixed(1)}x`,
        });
        socket.pushEvent({
          type: "map:viewport",
          centerLat: ctx.centerLat,
          centerLng: ctx.centerLng,
          zoom,
        });
        break;
      }
      case "reset-map": {
        const pins = createSeedPins();
        socket.assign({
          pins,
          selectedId: "pin-1",
          centerLat: 24,
          centerLng: 0,
          zoom: 1,
          nextPinId: 5,
          lastEventSummary: "Reset map viewport and seeded pins",
        });
        socket.pushEvent({ type: "map:sync", pins, selectedId: "pin-1" });
        socket.pushEvent({ type: "map:viewport", centerLat: 24, centerLng: 0, zoom: 1 });
        break;
      }
    }
  },
  render(ctx) {
    const selectedPin = ctx.pins.find((p) => p.id === ctx.selectedId) ?? null;

    return (
      <section
        id="tsx-map-hook"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="mb-1">Interactive Coordinate Map Hook</h1>
            <p className="m-0 text-sm text-slate-600">
              Zero-CDN Canvas map driven by <code className="text-xs">defineHooks()</code> with
              bidirectional <code className="text-xs">this.pushEvent</code> ↔{" "}
              <code className="text-xs">socket.pushEvent</code> interop.
            </p>
          </div>
          <span className="inline-flex items-center rounded-full border border-brand/25 bg-teal-50 px-3 py-1 font-mono text-xs font-semibold text-brand-dark">
            {ctx.pins.length} pins · {ctx.zoom.toFixed(1)}x
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-600">Drop pin as:</span>
                {CATEGORIES.map((category) => {
                  const active = ctx.activeCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      phx-click="set-category"
                      phx-value-category={category}
                      className={
                        active
                          ? "rounded-full border-brand bg-brand px-2.5 py-0.5 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark"
                          : "rounded-full px-2.5 py-0.5 text-xs text-slate-600"
                      }>
                      {category}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  id="map-zoom-out"
                  type="button"
                  phx-click="zoom"
                  phx-value-delta="-0.5"
                  className="px-2.5 py-1 font-mono text-xs">
                  -
                </button>
                <button
                  id="map-zoom-in"
                  type="button"
                  phx-click="zoom"
                  phx-value-delta="0.5"
                  className="px-2.5 py-1 font-mono text-xs">
                  +
                </button>
                <button
                  id="map-reset-btn"
                  type="button"
                  phx-click="reset-map"
                  className="px-2.5 py-1 text-xs">
                  Reset
                </button>
              </div>
            </div>

            <div
              id="coordinate-map-surface"
              phx-hook="CoordinateMapHook"
              phx-update="ignore"
              data-pins={JSON.stringify(ctx.pins)}
              data-selected-id={ctx.selectedId ?? ""}
              data-center-lat={ctx.centerLat}
              data-center-lng={ctx.centerLng}
              data-zoom={ctx.zoom}
              className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 shadow-inner">
              <canvas
                id="coordinate-map-canvas"
                aria-label="Interactive world coordinate map"
                className="block h-[360px] w-full"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900 px-3.5 py-2 font-mono text-[11px] text-slate-300">
                <span id="map-hook-status">Hook mounted — click to drop pins or drag to pan</span>
                <span className="text-slate-500">Scroll to zoom · Offline Canvas</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <span className="block text-slate-500">Viewport Center</span>
                <span id="map-viewport-coords" className="font-mono font-semibold text-slate-900">
                  {ctx.centerLat.toFixed(2)}°, {ctx.centerLng.toFixed(2)}°
                </span>
              </div>
              <div>
                <span className="block text-slate-500">Selected Pin</span>
                <span id="map-selected-label" className="font-semibold text-brand-dark">
                  {selectedPin ? selectedPin.label : "None"}
                </span>
              </div>
              <div>
                <span className="block text-slate-500">Last Event</span>
                <span
                  id="map-last-event"
                  className="block truncate font-medium text-slate-700"
                  title={ctx.lastEventSummary}>
                  {ctx.lastEventSummary}
                </span>
              </div>
            </div>
          </div>

          <aside className="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-4 lg:col-span-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="m-0 text-sm font-semibold text-slate-900">
                Pinned Locations ({ctx.pins.length})
              </h2>
              <span className="font-mono text-[11px] text-slate-500">Click to focus</span>
            </div>

            <ul id="map-pin-list" className="m-0 flex list-none flex-col gap-2 p-0">
              {ctx.pins.length === 0 ? (
                <li className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-5 text-center text-xs text-slate-500">
                  No pins yet. Click anywhere on the map to add one!
                </li>
              ) : (
                ctx.pins.map((pin) => {
                  const isSelected = pin.id === ctx.selectedId;
                  return (
                    <li
                      key={pin.id}
                      id={`sidebar-${pin.id}`}
                      className={
                        isSelected
                          ? "flex items-center justify-between gap-2 rounded-lg border border-brand bg-teal-50/70 px-3 py-2.5"
                          : "flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5"
                      }>
                      <button
                        type="button"
                        phx-click="focus-pin"
                        phx-value-id={pin.id}
                        className="flex min-w-0 flex-1 flex-col items-start border-0 bg-transparent p-0 text-left shadow-none hover:bg-transparent">
                        <div className="flex w-full min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {pin.label}
                          </span>
                          <span
                            className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              CATEGORY_BADGE_CLASSES[pin.category]
                            }`}>
                            {pin.category}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {pin.lat.toFixed(2)}°, {pin.lng.toFixed(2)}°
                        </div>
                      </button>
                      <button
                        type="button"
                        phx-click="delete-pin"
                        phx-value-id={pin.id}
                        aria-label={`Delete ${pin.label}`}
                        className="shrink-0 border-rose-200 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50">
                        ×
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </aside>
        </div>
      </section>
    );
  },
});
