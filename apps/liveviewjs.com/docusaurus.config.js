// @ts-check
// Note: type annotations allow type checking and IDEs autocompletion

const prismEditorialTheme = require("./src/prismEditorialTheme");

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: "LiveViewJS",
  tagline: "Real-time LiveView apps in TypeScript for Node.js, Bun, Cloudflare Workers, and WASM",
  url: "https://www.liveviewjs.com",
  baseUrl: "/",
  onBrokenLinks: "throw",
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: "warn",
    },
  },
  favicon: "img/favicon.ico",
  trailingSlash: false,
  headTags: [
    {
      tagName: "link",
      attributes: {
        rel: "alternate",
        type: "text/plain",
        href: "/llms.txt",
      },
    },
    {
      tagName: "script",
      attributes: {
        type: "application/ld+json",
      },
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "WebSite",
            name: "LiveViewJS",
            url: "https://www.liveviewjs.com",
            description:
              "Real-time LiveView apps in TypeScript and TSX for Node.js, Bun, Cloudflare Workers, and WASM.",
          },
          {
            "@type": "SoftwareApplication",
            name: "LiveViewJS",
            applicationCategory: "DeveloperApplication",
            operatingSystem: "Cross-platform (Node.js, Bun, Cloudflare Workers, Browser WASM)",
            url: "https://www.liveviewjs.com",
            downloadUrl: "https://www.npmjs.com/package/liveviewjs",
            license: "https://opensource.org/licenses/MIT",
            codeRepository: "https://github.com/floodfx/liveviewjs",
            author: {
              "@type": "Person",
              name: "Donnie Flood",
            },
            offers: {
              "@type": "Offer",
              price: "0",
              priceCurrency: "USD",
            },
          },
        ],
      }),
    },
  ],

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: "floodfx", // Usually your GitHub org/user name.
  projectName: "liveviewjs", // Usually your repo name.

  // Even if you don't use internalization, you can use this field to set useful
  // metadata like html lang. For example, if your site is Chinese, you may want
  // to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: "en",
    locales: ["en"],
  },

  presets: [
    [
      "classic",
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: require.resolve("./sidebars.js"),
        },
        blog: false,
        theme: {
          customCss: require.resolve("./src/css/custom.css"),
        },
        gtag: {
          trackingID: 'G-WXB1PQ0VMD',
          anonymizeIP: true,
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      image: "img/og-card.png",
      metadata: [
        { property: "og:site_name", content: "LiveViewJS" },
        { property: "og:type", content: "website" },
        { name: "twitter:site", content: "@liveviewjs" },
        { name: "twitter:creator", content: "@liveviewjs" },
        {
          name: "keywords",
          content:
            "LiveViewJS, TypeScript LiveView, TSX, Phoenix LiveView, real-time web framework, Node.js, Bun, Cloudflare Workers, WASM, UI components",
        },
      ],
      colorMode: {
        defaultMode: "dark",
        disableSwitch: true,
        respectPrefersColorScheme: false,
      },
      navbar: {
        title: "LiveViewJS",
        logo: {
          alt: "LiveViewJS Logo",
          src: "img/logo.svg",
        },
        items: [
          {
            type: "doc",
            docId: "overview/introduction",
            position: "left",
            label: "Documentation",
          },
          {
            type: "dropdown",
            label: "Components",
            position: "left",
            items: [
              {
                label: "Docs & Install",
                to: "/docs/components",
              },
              {
                label: "CLI Reference",
                to: "/docs/components/cli",
              },
              {
                label: "Core UI Catalog",
                to: "pathname:///examples/ui-components/",
                target: "_self",
              },
              {
                label: "AI Agent Catalog",
                to: "pathname:///examples/ai-components/",
                target: "_self",
              },
            ],
          },
          {
            to: "/playground",
            label: "Playground",
            position: "left",
          },
          {
            to: "pathname:///examples/",
            label: "Examples",
            position: "left",
            target: "_self",
          },
          // {to: '/blog', label: 'Blog', position: 'left'},
          {
            href: "https://github.com/floodfx/liveviewjs",
            label: "GitHub",
            position: "right",
          },
        ],
      },
      footer: {
        style: "dark",
        links: [
          {
            title: "Docs",
            items: [
              {
                label: "Intro",
                to: "/docs/overview/introduction",
              },
              {
                label: "Quick Starts",
                to: "/docs/quick-starts/project-setup",
              },
              {
                label: "Components",
                to: "/docs/components",
              },
              {
                label: "Playground",
                to: "/playground",
              },
              {
                label: "llms.txt",
                to: "pathname:///llms.txt",
              },
            ],
          },
          {
            title: "Community",
            items: [
              {
                label: "Twitter",
                href: "https://twitter.com/liveviewjs",
              },
            ],
          },
          {
            title: "More",
            items: [
              // {
              //   label: 'Blog',
              //   to: '/blog',
              // },
              {
                label: "GitHub",
                href: "https://github.com/floodfx/liveviewjs",
              },
            ],
          },
        ],
        copyright: `Copyright © ${new Date().getFullYear()} Donnie Flood`,
      },
      prism: {
        theme: prismEditorialTheme,
        darkTheme: prismEditorialTheme,
      },
    }),
  plugins: [
    async function myPlugin(context, options) {
      return {
        name: "docusaurus-tailwindcss",
        configurePostCss(postcssOptions) {
          // Appends TailwindCSS and AutoPrefixer.
          postcssOptions.plugins.push(require("tailwindcss"));
          postcssOptions.plugins.push(require("autoprefixer"));
          return postcssOptions;
        },
      };
    },
  ],
};

module.exports = config;
