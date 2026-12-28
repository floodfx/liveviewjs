// Shared dark editorial Prism theme matching LiveViewJS homepage & docs
// Plain CommonJS so both docusaurus.config.js and TSX components can import it.

/** @type {import("prism-react-renderer").PrismTheme} */
const prismEditorialTheme = {
  plain: {
    color: "#e2e8f0",
    backgroundColor: "#06090f",
  },
  styles: [
    {
      types: ["comment", "prolog", "doctype", "cdata"],
      style: {
        color: "#64748b",
        fontStyle: "italic",
      },
    },
    {
      types: ["punctuation", "operator"],
      style: {
        color: "#94a3b8",
      },
    },
    {
      types: ["keyword", "atrule", "builtin", "tag", "deleted"],
      style: {
        color: "#5eead4",
      },
    },
    {
      types: ["attr-name", "property", "symbol", "constant"],
      style: {
        color: "#7dd3fc",
      },
    },
    {
      types: ["function", "function-variable", "method"],
      style: {
        color: "#f8fafc",
      },
    },
    {
      types: ["class-name", "maybe-class-name", "namespace"],
      style: {
        color: "#c4b5fd",
      },
    },
    {
      types: ["string", "char", "attr-value", "inserted", "template-string"],
      style: {
        color: "#a5f3fc",
      },
    },
    {
      types: ["number", "boolean", "regex", "important"],
      style: {
        color: "#fbbf24",
      },
    },
    {
      types: ["variable", "parameter"],
      style: {
        color: "#e2e8f0",
      },
    },
    {
      types: ["selector", "entity", "url"],
      style: {
        color: "#38bdf8",
      },
    },
  ],
};

module.exports = prismEditorialTheme;
