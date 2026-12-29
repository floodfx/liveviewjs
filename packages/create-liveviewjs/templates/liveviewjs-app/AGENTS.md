# LiveViewJS Project Guide for AI Agents

Read `./node_modules/liveviewjs/AGENTS.md` for the complete offline API reference before making changes.

## Project Conventions

- **Routes**: Add LiveViews in `app/routes/*.tsx` and register them in `app/handler.ts` (`createModuleMapRouter`).
- **Cascading layouts**: Place `_layout.tsx` inside `app/routes/` (or any subdirectory) to wrap nested routes. Set `layout: false` on a `createLiveView` to opt out.
- **UI Components**: Run `npx liveviewjs list` to browse copy-in TSX components, `npx liveviewjs info <name>` to inspect exports and usage, and `npx liveviewjs add <names...>` to install them into `app/components/ui/` (auto-includes `cn.ts`, `theme.css`, and synced `index.ts`).
- **Typechecking & building**: Run `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`node build.mjs`).

## Anti-Hallucination Guardrails

- **No React hooks or client handlers**: Never write `useState`, `useEffect`, `onClick`, or `onChange`. Store state on the server with `socket.assign(...)`, `socket.stream(...)`, or `socket.assignAsync(...)`, and trigger events via `phx-click`, `phx-change`, `phx-submit`, or `JS.*`.
- **No React/Radix UI packages**: Never install `@radix-ui/*`, `lucide-react`, or other React component libraries. Use `npx liveviewjs add <names...>` instead.
- **Single package only**: Import from `"liveviewjs"`, `"liveviewjs/web"`, `"liveviewjs/node"`, `"liveviewjs/bun"`, `"liveviewjs/workerd"`, or `"liveviewjs/vite"`. Never import retired `@liveviewjs/*` packages.
- **Forms & CSRF**: Always use `<Form for={form} csrfToken={meta.csrfToken} ...>` for form submissions.
