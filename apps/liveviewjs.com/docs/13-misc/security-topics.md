---
sidebar_position: 1
---

import { SecurityFlowDiagram } from "@site/src/components/DocsVisuals";

# Security Topics

LiveViewJS protects WebSocket joins, forms, and session payloads out of the box.

<SecurityFlowDiagram />

## CSRF Protection

Cross-Site Request Forgery (CSRF) tokens verify that socket joins and form submissions come from your rendered page.

### WebSocket Join Token
- Every initial HTML response embeds a CSRF token in `<meta name="csrf-token">`.
- The LiveView client reads that token automatically and sends it during `phx_join`.
- The server verifies the token before mounting the stateful socket.

### Form Submissions
- `<Form csrfToken={meta.csrfToken}>` and `form_for` automatically add a hidden `_csrf_token` field.
- On submit, the server compares `_csrf_token` against the page token and **rejects mismatches**.

:::warning Missing Form Tokens
If `_csrf_token` is omitted completely from a custom `<form>`, the server logs a warning and still allows the submission. Always pass `csrfToken={meta.csrfToken}` to `<Form>` (or render `<CsrfInput token={meta.csrfToken} />`).
:::

## Session Data

To pass HTTP session data into a LiveView's `mount()` callback:

1. Implement `getSessionData` on your server adaptor returning a JSON-serializable object.
2. LiveViewJS encodes it using the configured `SerDe` and sends it on WebSocket join.
3. The server decodes it and exposes it as `session` inside `mount`.

### Signing vs. Encryption
- The default `SerDe` uses **signed JWTs** to prevent tampering.
- Signed JWTs are **not encrypted**. Never store secrets or sensitive PII inside them without providing a custom encrypted `SerDe`.

## Questions or Reports

If you spot a security concern or have hardening questions, please open an issue on the [LiveViewJS GitHub repository](https://github.com/floodfx/liveviewjs/issues).
