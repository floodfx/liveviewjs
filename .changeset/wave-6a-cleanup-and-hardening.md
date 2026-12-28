---
"liveviewjs": patch
---

Remove dead pre-`WsHandler` v0.2 socket code, modularize `WsHandler` with typed `WsSocketHost`, enforce zero-Node core purity, fix 4 `fast-check`-discovered diff/comprehension bugs and 4 `WsHandler` concurrency/leak/error-boundary bugs, add nested stateful `LiveComponent` and component-scoped upload support, and expand differential Phoenix `1.2.18` verification to 20 scenarios across Node, Bun, and Cloudflare `workerd`.
