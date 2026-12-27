# LiveViewJS

![LiveViewJS Logo](https://raw.githubusercontent.com/floodfx/liveviewjs/main/liveviewjs-logo.png)

*Real-time, multiplayer LiveView apps in TypeScript & TSX for Node.js, Bun, and Cloudflare Workers.*

Learn more at [LiveViewJS.com](https://www.liveviewjs.com).

## Why LiveViewJS?

Write rich, reactive web apps entirely in TypeScript and TSX without building a separate REST/GraphQL API or client state store:

- **Single unified package (`liveviewjs`)** with zero-config subpath exports for `liveviewjs/web`, `liveviewjs/node`, `liveviewjs/bun`, `liveviewjs/workerd`, `liveviewjs/vite`, and `liveviewjs/jsx-runtime`.
- **Server-rendered TSX templates** with compile-time static hoisting, incremental DOM diffs, typed `phx-*` bindings, and full SSR first paint.
- **Full-stack primitives built in**: stateful `LiveComponent`s, Zod form validation & recovery, typed routing & cascading `_layout.tsx`, O(1) memory streams, `AbortSignal`-driven async assigns (`<AsyncResult>`), client `JS` commands, typed `defineHooks()`, chunked & external file uploads, and cross-runtime PubSub (in-process, `BroadcastChannel`, Redis, or Cloudflare Durable Objects).
- **Agent-ready out of the box**: ships `node_modules/liveviewjs/AGENTS.md`, inline `.d.ts` `@example` JSDoc blocks, `llms.txt` / `llms-full.txt` on liveviewjs.com, and an installable skill at [skills/liveviewjs/SKILL.md](https://github.com/floodfx/liveviewjs/blob/main/skills/liveviewjs/SKILL.md).

## Quick Start

```bash
npx create-liveviewjs my-app --runtime node
cd my-app
npm install
npm run start
```

Or target Bun or Cloudflare Workers directly:

```bash
npx create-liveviewjs my-app --runtime bun
npx create-liveviewjs my-app --runtime workerd
```

## Documentation & Verification

- [LiveViewJS Documentation](https://www.liveviewjs.com)
- [AI Agent Skill (`skills/liveviewjs/SKILL.md`)](https://github.com/floodfx/liveviewjs/blob/main/skills/liveviewjs/SKILL.md)
- [Offline Package Reference (`packages/liveviewjs/AGENTS.md`)](https://github.com/floodfx/liveviewjs/blob/main/packages/liveviewjs/AGENTS.md)
- [Roadmap & Definition of Done](https://github.com/floodfx/liveviewjs/blob/main/docs/roadmap/README.md)
- [Capability Parity Ledger](https://github.com/floodfx/liveviewjs/blob/main/docs/roadmap/capabilities.md)
- [Compatibility Baseline](https://github.com/floodfx/liveviewjs/blob/main/compatibility/liveview.json)
- [Verification-First Architecture Decision](https://github.com/floodfx/liveviewjs/blob/main/docs/architecture/verification-first-parity.md)
