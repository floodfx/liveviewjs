# LiveViewJS Project Guide for AI Agents

Read `./node_modules/liveviewjs/AGENTS.md` for the complete offline API reference before making changes.

## Project Conventions

- **Routes**: Add LiveViews in `app/routes/*.tsx` and register them in `app/handler.ts` (`createModuleMapRouter`).
- **Cascading layouts**: Place `_layout.tsx` inside `app/routes/` (or any subdirectory) to wrap nested routes. Set `layout: false` on a `createLiveView` to opt out.
- **Typechecking & building**: Run `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`node build.mjs`).

## Anti-Hallucination Guardrails

- **No React hooks or client handlers**: Never write `useState`, `useEffect`, `onClick`, or `onChange`. Store state on the server with `socket.assign(...)`, `socket.stream(...)`, or `socket.assignAsync(...)`, and trigger events via `phx-click`, `phx-change`, `phx-submit`, or `JS.*`.
- **Single package only**: Import from `"liveviewjs"`, `"liveviewjs/web"`, `"liveviewjs/node"`, `"liveviewjs/bun"`, `"liveviewjs/workerd"`, or `"liveviewjs/vite"`. Never import retired `@liveviewjs/*` packages.
- **Forms & CSRF**: Always use `<Form for={form} csrfToken={meta.csrfToken} ...>` for form submissions.
