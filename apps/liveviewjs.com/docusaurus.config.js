// @ts-check
// Note: type annotations allow type checking and IDEs autocompletion

const { themes: prismThemes } = require("prism-react-renderer");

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
        blog: {
          showReadingTime: true,
          onUntruncatedBlogPosts: "ignore",
        },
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
                label: "Stack Overflow",
                href: "https://stackoverflow.com/questions/tagged/liveviewjs",
              },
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
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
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
