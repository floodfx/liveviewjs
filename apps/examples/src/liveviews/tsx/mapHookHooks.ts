import { defineHooks } from "liveviewjs";

export interface MapHookPinPayload {
  id: string;
  label: string;
  category: string;
  lat: number;
  lng: number;
}

interface ViewportState {
  centerLat: number;
  centerLng: number;
  zoom: number;
}

// Simplified stylized continent outlines ([lng, lat] pairs) for zero-CDN offline canvas rendering
const CONTINENT_POLYGONS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // North America
  [
    [-166, 65],
    [-140, 70],
    [-95, 70],
    [-62, 58],
    [-55, 47],
    [-70, 41],
    [-81, 25],
    [-97, 26],
    [-105, 19],
    [-84, 9],
    [-92, 15],
    [-117, 32],
    [-125, 49],
    [-150, 60],
  ],
  // Greenland
  [
    [-52, 60],
    [-42, 60],
    [-20, 72],
    [-35, 81],
    [-60, 76],
  ],
  // South America
  [
    [-80, 9],
    [-62, 10],
    [-35, -6],
    [-40, -22],
    [-58, -38],
    [-68, -54],
    [-75, -45],
    [-71, -18],
    [-81, -5],
  ],
  // Europe
  [
    [-10, 36],
    [3, 43],
    [-5, 48],
    [10, 54],
    [6, 61],
    [28, 70],
    [42, 66],
    [40, 48],
    [28, 41],
    [15, 38],
    [0, 38],
  ],
  // Africa
  [
    [-17, 15],
    [-6, 35],
    [10, 37],
    [32, 31],
    [51, 11],
    [40, -10],
    [33, -26],
    [18, -34],
    [12, -17],
    [9, 4],
    [-8, 5],
  ],
  // Asia
  [
    [28, 41],
    [42, 48],
    [55, 68],
    [105, 73],
    [168, 66],
    [142, 52],
    [130, 35],
    [121, 23],
    [105, 10],
    [98, 16],
    [77, 8],
    [66, 25],
    [45, 29],
    [35, 36],
  ],
  // Japan
  [
    [130, 31],
    [136, 34],
    [141, 38],
    [145, 44],
    [140, 41],
    [131, 34],
  ],
  // Australia
  [
    [114, -22],
    [130, -12],
    [142, -11],
    [153, -28],
    [147, -38],
    [135, -35],
    [115, -34],
  ],
];

const CATEGORY_COLORS: Record<string, string> = {
  HQ: "#0cafba",
  "Edge POP": "#38bdf8",
  Region: "#a78bfa",
  Waypoint: "#f59e0b",
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundCoord(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Strongly typed zero-CDN interactive Canvas coordinate map hook for `/map`.
 * Spread `...mapDemoHooks` into `new LiveSocket("/live", Socket, { hooks })`.
 */
export const mapDemoHooks = defineHooks({
  CoordinateMapHook: {
    mounted() {
      const container = this.el as HTMLElement;
      const canvas = container.querySelector<HTMLCanvasElement>("#coordinate-map-canvas");
      const statusEl = container.querySelector<HTMLElement>("#map-hook-status");
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      let pins: MapHookPinPayload[] = [];
      try {
        pins = JSON.parse(container.dataset.pins ?? "[]") as MapHookPinPayload[];
      } catch {
        pins = [];
      }
      let selectedId: string | null = container.dataset.selectedId || null;

      const viewport: ViewportState = {
        centerLat: Number(container.dataset.centerLat ?? "20") || 20,
        centerLng: Number(container.dataset.centerLng ?? "0") || 0,
        zoom: Number(container.dataset.zoom ?? "1") || 1,
      };

      let isDragging = false;
      let didDrag = false;
      let dragStartX = 0;
      let dragStartY = 0;
      let dragOriginLat = viewport.centerLat;
      let dragOriginLng = viewport.centerLng;
      let hoverCoord: { lat: number; lng: number } | null = null;
      let lastPanPush = 0;
      let pulsePhase = 0;
      let rafId = 0;

      const setStatus = (msg: string) => {
        if (statusEl) statusEl.textContent = msg;
      };

      const project = (lat: number, lng: number, width: number, height: number) => {
        const pxPerDegX = (width / 360) * viewport.zoom;
        const pxPerDegY = (height / 170) * viewport.zoom;
        const x = width / 2 + (lng - viewport.centerLng) * pxPerDegX;
        const y = height / 2 - (lat - viewport.centerLat) * pxPerDegY;
        return { x, y };
      };

      const unproject = (x: number, y: number, width: number, height: number) => {
        const pxPerDegX = (width / 360) * viewport.zoom;
        const pxPerDegY = (height / 170) * viewport.zoom;
        const lng = clamp(viewport.centerLng + (x - width / 2) / pxPerDegX, -180, 180);
        const lat = clamp(viewport.centerLat - (y - height / 2) / pxPerDegY, -80, 80);
        return { lat: roundCoord(lat), lng: roundCoord(lng) };
      };

      const draw = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(320, Math.floor(rect.width || 640));
        const height = Math.max(240, Math.floor(rect.height || 380));
        if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
          canvas.width = width * dpr;
          canvas.height = height * dpr;
        }

        ctx.save();
        ctx.scale(dpr, dpr);

        // Ocean background
        const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
        bgGrad.addColorStop(0, "#0b1324");
        bgGrad.addColorStop(1, "#0f172a");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // Latitude / longitude graticule lines
        ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
        ctx.lineWidth = 1;
        for (let lng = -180; lng <= 180; lng += 30) {
          const { x } = project(0, lng, width, height);
          if (x < -1 || x > width + 1) continue;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }
        for (let lat = -60; lat <= 60; lat += 30) {
          const { y } = project(lat, 0, width, height);
          if (y < -1 || y > height + 1) continue;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }

        // Equator & Prime Meridian accent lines
        ctx.strokeStyle = "rgba(12, 175, 186, 0.25)";
        const eq = project(0, 0, width, height);
        ctx.beginPath();
        ctx.moveTo(0, eq.y);
        ctx.lineTo(width, eq.y);
        ctx.moveTo(eq.x, 0);
        ctx.lineTo(eq.x, height);
        ctx.stroke();

        // Stylized continent polygons
        ctx.fillStyle = "rgba(30, 41, 59, 0.92)";
        ctx.strokeStyle = "rgba(100, 116, 139, 0.45)";
        ctx.lineWidth = 1.1;
        for (const poly of CONTINENT_POLYGONS) {
          ctx.beginPath();
          poly.forEach(([lng, lat], idx) => {
            const pt = project(lat, lng, width, height);
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Connecting geodesic arcs between consecutive pins
        if (pins.length >= 2) {
          ctx.strokeStyle = "rgba(12, 175, 186, 0.28)";
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          pins.forEach((pin, idx) => {
            const pt = project(pin.lat, pin.lng, width, height);
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Render label pills first (selected above dot, unselected below dot) so pin dots stay unobstructed
        const projectedPins = pins.map((pin) => ({
          pin,
          pt: project(pin.lat, pin.lng, width, height),
          isSelected: pin.id === selectedId,
        }));

        ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
        for (const { pin, pt, isSelected } of projectedPins) {
          const textWidth = ctx.measureText(pin.label).width;
          const pillW = textWidth + 12;
          const pillH = 20;
          const pillX = clamp(pt.x - pillW / 2, 8, Math.max(8, width - pillW - 8));
          const preferAbove = isSelected && pt.y > 42;
          const pillY = preferAbove ? pt.y - pillH - 12 : Math.min(height - 38 - pillH, pt.y + 11);
          ctx.fillStyle = isSelected ? "rgba(12, 175, 186, 0.94)" : "rgba(15, 23, 42, 0.86)";
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 5);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.fillText(pin.label, pillX + 6, pillY + 13.5);
        }

        // Render pin dots above labels so markers are never hidden by neighboring pills
        for (const { pin, pt, isSelected } of projectedPins) {
          const { x, y } = pt;
          const color = CATEGORY_COLORS[pin.category] ?? "#0cafba";

          if (isSelected) {
            const pulseRadius = 11 + Math.sin(pulsePhase) * 4;
            ctx.beginPath();
            ctx.arc(x, y, pulseRadius, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(12, 175, 186, 0.22)";
            ctx.fill();
            ctx.strokeStyle = "rgba(12, 175, 186, 0.85)";
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(x, y, isSelected ? 6.5 : 5, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.75;
          ctx.stroke();
        }

        // Live hover coordinate HUD in bottom-left
        const hudText = hoverCoord
          ? `Cursor ${hoverCoord.lat.toFixed(2)}°, ${hoverCoord.lng.toFixed(
              2
            )}° · Zoom ${viewport.zoom.toFixed(1)}x`
          : `Center ${viewport.centerLat.toFixed(2)}°, ${viewport.centerLng.toFixed(
              2
            )}° · Zoom ${viewport.zoom.toFixed(1)}x`;
        ctx.font = "500 11px ui-monospace, SFMono-Regular, Menlo, monospace";
        const hudW = ctx.measureText(hudText).width + 16;
        ctx.fillStyle = "rgba(2, 6, 23, 0.78)";
        ctx.beginPath();
        ctx.roundRect(12, height - 32, hudW, 22, 6);
        ctx.fill();
        ctx.fillStyle = "#cbd5e1";
        ctx.fillText(hudText, 20, height - 17);

        ctx.restore();
      };

      const animate = () => {
        pulsePhase = (pulsePhase + 0.08) % (Math.PI * 2);
        draw();
        rafId = window.requestAnimationFrame(animate);
      };
      rafId = window.requestAnimationFrame(animate);

      const getCanvasPoint = (ev: MouseEvent) => {
        const rect = canvas.getBoundingClientRect();
        return {
          x: ev.clientX - rect.left,
          y: ev.clientY - rect.top,
          width: Math.max(320, Math.floor(rect.width || 640)),
          height: Math.max(240, Math.floor(rect.height || 380)),
        };
      };

      const pushViewportThrottled = (force = false) => {
        const now = Date.now();
        if (!force && now - lastPanPush < 120) return;
        lastPanPush = now;
        this.pushEvent("pan-viewport", {
          centerLat: roundCoord(viewport.centerLat),
          centerLng: roundCoord(viewport.centerLng),
          zoom: Math.round(viewport.zoom * 10) / 10,
        });
      };

      const onMouseDown = (ev: MouseEvent) => {
        isDragging = true;
        didDrag = false;
        dragStartX = ev.clientX;
        dragStartY = ev.clientY;
        dragOriginLat = viewport.centerLat;
        dragOriginLng = viewport.centerLng;
        canvas.style.cursor = "grabbing";
      };

      const onMouseMove = (ev: MouseEvent) => {
        const pt = getCanvasPoint(ev);
        hoverCoord = unproject(pt.x, pt.y, pt.width, pt.height);
        if (!isDragging) return;
        const dx = ev.clientX - dragStartX;
        const dy = ev.clientY - dragStartY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          didDrag = true;
        }
        if (didDrag) {
          const degPerPxX = 360 / (pt.width * viewport.zoom);
          const degPerPxY = 170 / (pt.height * viewport.zoom);
          viewport.centerLng = clamp(dragOriginLng - dx * degPerPxX, -180, 180);
          viewport.centerLat = clamp(dragOriginLat + dy * degPerPxY, -75, 75);
          pushViewportThrottled(false);
        }
      };

      const onMouseUp = (ev: MouseEvent) => {
        if (!isDragging) return;
        isDragging = false;
        canvas.style.cursor = "crosshair";

        if (didDrag) {
          pushViewportThrottled(true);
          setStatus(
            `Panned to (${viewport.centerLat.toFixed(1)}°, ${viewport.centerLng.toFixed(1)}°)`
          );
          return;
        }

        // Click: check if user clicked an existing pin first
        const pt = getCanvasPoint(ev);
        for (const pin of pins) {
          const pinPt = project(pin.lat, pin.lng, pt.width, pt.height);
          const dist = Math.hypot(pt.x - pinPt.x, pt.y - pinPt.y);
          if (dist <= 12) {
            selectedId = pin.id;
            this.pushEvent("select-pin", { id: pin.id }, (reply) => {
              setStatus(String(reply?.ack ?? `Selected ${pin.label}`));
            });
            return;
          }
        }

        // Otherwise drop a new pin at the clicked coordinates
        const coord = unproject(pt.x, pt.y, pt.width, pt.height);
        this.pushEvent("drop-pin", { lat: coord.lat, lng: coord.lng }, (reply) => {
          setStatus(String(reply?.ack ?? `Dropped pin at ${coord.lat}°, ${coord.lng}°`));
        });
      };

      const onMouseLeave = () => {
        hoverCoord = null;
        if (isDragging) {
          isDragging = false;
          canvas.style.cursor = "crosshair";
          pushViewportThrottled(true);
        }
      };

      const onWheel = (ev: WheelEvent) => {
        ev.preventDefault();
        const delta = ev.deltaY < 0 ? 0.25 : -0.25;
        viewport.zoom = clamp(Math.round((viewport.zoom + delta) * 100) / 100, 1, 4);
        pushViewportThrottled(true);
      };

      canvas.style.cursor = "crosshair";
      canvas.addEventListener("mousedown", onMouseDown);
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
      canvas.addEventListener("mouseleave", onMouseLeave);
      canvas.addEventListener("wheel", onWheel, { passive: false });

      // Server -> Hook event listeners
      this.handleEvent<{ pins: MapHookPinPayload[]; selectedId: string | null }>(
        "map:sync",
        (payload) => {
          pins = Array.isArray(payload.pins) ? payload.pins : pins;
          selectedId = payload.selectedId ?? null;
          draw();
        }
      );

      this.handleEvent<{
        id: string;
        label: string;
        lat: number;
        lng: number;
        zoom?: number;
      }>("map:focus", (payload) => {
        selectedId = payload.id;
        viewport.centerLat = clamp(payload.lat, -75, 75);
        viewport.centerLng = clamp(payload.lng, -180, 180);
        if (typeof payload.zoom === "number") {
          viewport.zoom = clamp(payload.zoom, 1, 4);
        }
        setStatus(
          `Focused ${payload.label} (${payload.lat.toFixed(2)}°, ${payload.lng.toFixed(2)}°)`
        );
        draw();
      });

      this.handleEvent<{ centerLat: number; centerLng: number; zoom: number }>(
        "map:viewport",
        (payload) => {
          viewport.centerLat = clamp(payload.centerLat, -75, 75);
          viewport.centerLng = clamp(payload.centerLng, -180, 180);
          viewport.zoom = clamp(payload.zoom, 1, 4);
          setStatus(`Viewport synced (${viewport.zoom.toFixed(1)}x)`);
          draw();
        }
      );

      this._cleanup = () => {
        window.cancelAnimationFrame(rafId);
        canvas.removeEventListener("mousedown", onMouseDown);
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
        canvas.removeEventListener("mouseleave", onMouseLeave);
        canvas.removeEventListener("wheel", onWheel);
      };
    },
    destroyed() {
      if (typeof this._cleanup === "function") {
        (this._cleanup as () => void)();
      }
      this._cleanup = null;
    },
  },
});
