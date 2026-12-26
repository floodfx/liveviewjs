---
sidebar_position: 1
---

# Forms, Validation & Auto-Recovery

LiveViewJS implements Phoenix LiveView `1.2.18` form bindings, nested Plug/Phoenix bracket parameter decoding, `_unused_*` untouched-field tracking, CSRF validation, and automatic reconnect recovery (`phx-auto-recover`).

## Form Bindings

- `phx-change` — Fires whenever an input changes, sending URL-encoded form data (including nested fields like `profile[name]` and Phoenix `1.2.x` `_unused_*` markers for fields the user has not interacted with yet).
- `phx-submit` — Fires on form submission (omitting `_unused_*` markers so all validation errors become visible).
- `phx-auto-recover` — Automatically replays unsaved form inputs after a WebSocket disconnect/reconnect when the `<form>` has an `id` attribute (defaults to the `phx-change` event unless a custom event name or `"ignore"` is specified).

## Nested Parameters, `_unused_*` Tracking & CSRF

LiveViewJS automatically decodes incoming form payloads with `decodeFormParams`:

- Flat keys: `seats=3` → `{ seats: "3" }`
- Nested objects & arrays (Plug bracket notation): `user[name]=Alice&user[roles][]=admin&user[roles][]=editor` → `{ user: { name: "Alice", roles: ["admin", "editor"] } }`
- Untouched field markers: `profile[_unused_email]=&profile[email]=` → checked with `isFieldUsed(params, ["profile", "email"])` (returns `false` until touched or submitted).
- CSRF protection: include `<CsrfInput token={meta.csrfToken} />` in TSX forms to emit `<input type="hidden" name="_csrf_token" value={meta.csrfToken}>`; any mismatched `_csrf_token` is strictly rejected.

## TSX Form Validation with `LiveViewChangeset`

Pair `newChangesetFactory` with `visibleErrors` / `fieldError` so errors stay hidden on untouched (`_unused_*`) fields during `phx-change` and appear immediately on `phx-submit`:

```tsx
import {
  createLiveView,
  CsrfInput,
  fieldError,
  LiveViewChangeset,
  newChangesetFactory,
} from "liveviewjs";
import { z } from "zod";

const profileSchema = z.object({
  name: z.string().min(2, "must be at least 2 characters"),
  email: z.string().refine((v) => v.includes("@"), "must be a valid email"),
});

type Profile = z.infer<typeof profileSchema>;
const profileChangeset = newChangesetFactory<Profile>(profileSchema);

export const profileFormLiveView = createLiveView<
  { changeset: LiveViewChangeset<Profile>; params?: Record<string, any> },
  { type: "validate"; profile?: Record<string, any> } | { type: "save"; profile?: Record<string, any> }
>({
  mount(socket) {
    socket.assign({ changeset: profileChangeset({}, {}) });
  },
  handleEvent(event, socket) {
    const profile = event.profile ?? {};
    const next = profileChangeset({}, { name: profile.name ?? "", email: profile.email ?? "" }, event.type);
    socket.assign({ changeset: next, params: profile });
  },
  render(ctx, meta) {
    const nameErr = fieldError(ctx.changeset, "name", ctx.params);
    const emailErr = fieldError(ctx.changeset, "email", ctx.params);
    return (
      <form id="profile-form" phx-change="validate" phx-auto-recover="validate" phx-submit="save">
        <CsrfInput token={meta.csrfToken} />
        <input name="profile[name]" value={ctx.changeset.data.name ?? ""} />
        {nameErr && <span class="error">{nameErr}</span>}
        <input name="profile[email]" value={ctx.changeset.data.email ?? ""} />
        {emailErr && <span class="error">{emailErr}</span>}
        <button type="submit">Save</button>
      </form>
    );
  },
});
```
