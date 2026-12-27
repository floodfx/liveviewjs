# LiveViewJS App

Built with TypeScript, TSX, and `liveviewjs`.

## Getting Started

```bash
npm install
npm run typecheck
npm run start
```

## Structure

- `app/routes/_layout.tsx` — root cascading layout
- `app/routes/index.tsx` — home interactive counter LiveView
- `app/routes/about.tsx` — secondary LiveView route
- `app/handler.ts` — runtime-neutral `createLiveViewHandler` + `createModuleMapRouter`
- `app/client.ts` — browser LiveSocket entrypoint
- `AGENTS.md` — conventions and guardrails for AI coding agents
