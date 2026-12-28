import React from "react";
import useBaseUrl from "@docusaurus/useBaseUrl";

/**
 * Embeds a live interactive WASM-powered LiveViewJS example from `/examples/`
 * directly inside MDX documentation pages or the landing page hero.
 * The embedded `?embed=1` view already renders the Live Demo / TSX Source
 * toggle and "Open standalone" link.
 *
 * @param {object} props
 * @param {string} [props.path]
 * @param {string} [props.title]
 * @param {number | string} [props.height]
 * @param {"lazy" | "eager"} [props.loading]
 * @param {boolean} [props.bare]
 */
export default function LiveExample({
  path = "/counter",
  title,
  height = 440,
  loading = "lazy",
  bare = false,
}) {
  const rawPath = String(path || "/counter").trim();
  const [rawPathname, rawQuery = ""] = rawPath.split("?");
  const withLeadingSlash = rawPathname.startsWith("/") ? rawPathname : `/${rawPathname}`;
  const normalizedPathname = withLeadingSlash.endsWith("/")
    ? withLeadingSlash
    : `${withLeadingSlash}/`;

  const searchParams = new URLSearchParams(rawQuery);
  searchParams.set("embed", "1");

  const resolvedPath = useBaseUrl(`/examples${normalizedPathname}`);
  const src = `${resolvedPath}?${searchParams.toString()}`;
  const resolvedHeight = typeof height === "number" ? `${height}px` : height;
  const iframeTitle = title || `LiveViewJS ${withLeadingSlash} example`;

  if (bare) {
    return (
      <iframe
        loading={loading}
        title={iframeTitle}
        src={src}
        style={{
          display: "block",
          width: "100%",
          height: resolvedHeight,
          border: "0",
          background: "#f8fafc",
        }}
      />
    );
  }

  return (
    <div
      style={{
        margin: "1.25rem 0 1.5rem",
        borderRadius: "12px",
        border: "1px solid var(--ifm-color-emphasis-300, #d1d5db)",
        overflow: "hidden",
        background: "#f3f4f6",
        boxShadow: "0 1px 3px rgba(15, 23, 42, 0.08)",
      }}
    >
      <iframe
        loading={loading}
        title={iframeTitle}
        src={src}
        style={{
          display: "block",
          width: "100%",
          height: resolvedHeight,
          border: "0",
          borderRadius: "10px",
          background: "#f3f4f6",
        }}
      />
    </div>
  );
}
