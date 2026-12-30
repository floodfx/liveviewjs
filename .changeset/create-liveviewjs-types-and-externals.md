---
"create-liveviewjs": patch
---

Include `@types/phoenix` in scaffolded `devDependencies` so `npm run typecheck` passes out of the box across all runtimes, and mark the optional peer dependency `redis` as external in the `--runtime node` esbuild script so `npm run build` succeeds without `redis` installed.
