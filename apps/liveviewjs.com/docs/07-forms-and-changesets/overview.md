---
sidebar_position: 1
---

import LiveExample from "@site/src/components/LiveExample";

# Forms, Validation & Auto-Recovery

LiveViewJS provides typed form bindings, nested bracket parameter decoding, `_unused_*` untouched-field tracking, CSRF validation, and automatic reconnect recovery (`phx-auto-recover`).

## Recommended TSX Form API (`createFormFactory`, `<Form>`, `<Input>`)

Define your Zod schema once with `createFormFactory(schema, { as })`. It returns a plain, `structuredClone`-safe `LiveForm<T>` via `.empty()`, `.validate(event)`, and `.submit(event)`—automatically unwrapping namespaced payloads, stripping `_target`/`_csrf_token`/`_unused_*`, hiding errors on untouched fields during `phx-change`, and revealing all errors on `phx-submit`:

```tsx
import {
  createFormFactory,
  createLiveView,
  Form,
  Input,
  LiveForm,
} from "liveviewjs";
import { z } from "zod";

const contactSchema = z.object({
  name: z.string().min(2, "must be at least 2 characters"),
  email: z.string().refine((val) => val.includes("@"), "must be a valid email"),
});

type Contact = z.infer<typeof contactSchema>;
const contactForm = createFormFactory(contactSchema, { as: "contact" });

export const contactFormLiveView = createLiveView<
  { form: LiveForm<Contact>; saved?: Contact },
  | { type: "validate"; contact?: Record<string, unknown> }
  | { type: "save"; contact?: Record<string, unknown> }
>({
  mount(socket) {
    socket.assign({ form: contactForm.empty() });
  },
  handleEvent(event, socket) {
    if (event.type === "validate") {
      socket.assign({ form: contactForm.validate(event) });
    } else if (event.type === "save") {
      const form = contactForm.submit(event);
      socket.assign(
        form.result ? { form: contactForm.empty(), saved: form.result } : { form }
      );
    }
  },
  render(ctx, meta) {
    return (
      <Form
        id="contact-form"
        for={ctx.form}
        csrfToken={meta.csrfToken}
        phx-change="validate"
        phx-auto-recover="validate"
        phx-submit="save"
      >
        <Input for={ctx.form} name="name" label="Name" />
        <Input for={ctx.form} name="email" type="email" label="Email" />
        <button type="submit">Save Contact</button>
      </Form>
    );
  },
});
```

- `<Form for={ctx.form} csrfToken={meta.csrfToken} ...>` strips `for` before emitting HTML and prepends `<CsrfInput token={meta.csrfToken} />` when `csrfToken` is provided.
- `<Input for={ctx.form} name="email" ...>` typechecks `name` against `keyof T & string`, computes `id` / `name` / `value`, supports `type="textarea"` and `type="checkbox"`, and renders pre-filtered `<ErrorTag />` output automatically.

Try live Zod validation and submission below:

<LiveExample path="/forms" title="Interactive Form Validation LiveView" height={480} />

## Headless Inputs with `bindInputs` and `<ErrorTag>`

When you want complete control over markup and styling while keeping typed field bindings and pre-filtered errors, use `bindInputs(ctx.form)` (or `fieldAttrs`) together with `<ErrorTag>` or `ctx.form.errors`:

```tsx
import { bindInputs, ErrorTag, Form } from "liveviewjs";

const view = {
  render(ctx, meta) {
    const input = bindInputs(ctx.form);
    return (
      <Form
        id="profile-form"
        for={ctx.form}
        csrfToken={meta.csrfToken}
        phx-change="validate"
        phx-submit="save"
      >
        <label htmlFor="profile-name">Name</label>
        <input type="text" {...input("name", { id: "profile-name" })} />
        <ErrorTag for={ctx.form} name="name" id="error-name" class="error" />

        <label htmlFor="profile-email">Email</label>
        <input type="email" {...input("email", { id: "profile-email" })} />
        <ErrorTag
          for={ctx.form}
          name="email"
          id="error-email"
          class="error"
          alwaysRender
        />

        <button type="submit">Save</button>
      </Form>
    );
  },
};
```

Passing `{ id: "profile-name" }` into `input("name", overrides)` merges overrides before JSX spread so compiled templates never emit duplicate attributes.

## Form Bindings, Nested Params & CSRF

- `phx-change` — Fires whenever an input changes, sending URL-encoded form data (including nested fields like `profile[name]` and `_unused_*` markers for untouched fields).
- `phx-submit` — Fires on form submission (omitting `_unused_*` markers so all validation errors become visible).
- `phx-auto-recover` — Automatically replays unsaved form inputs after a WebSocket disconnect/reconnect when the `<form>` has an `id` attribute (defaults to the `phx-change` event unless a custom event name or `"ignore"` is specified).
- `decodeFormParams` decodes flat keys (`seats=3`), Plug bracket notation (`user[name]=Alice&user[roles][]=admin`), and `_unused_*` markers (checked with `isFieldUsed(params, ["profile", "email"])`).
- Include `csrfToken={meta.csrfToken}` on `<Form>` (or `<CsrfInput token={meta.csrfToken} />` directly); any mismatched `_csrf_token` is strictly rejected.

## Lower-Level Changeset Helpers (`newChangesetFactory`, `toForm`, `visibleErrors`, `fieldError`)

If you already manage raw `LiveViewChangeset<T>` values with `newChangesetFactory`, wrap them with `toForm(changeset, { as, params })` to get a plain `LiveForm<T>`, or query errors directly with `visibleErrors` and `fieldError`:

```tsx
import {
  fieldError,
  newChangesetFactory,
  toForm,
  visibleErrors,
} from "liveviewjs";

const profileChangeset = newChangesetFactory<Profile>(profileSchema);

// Convert any LiveViewChangeset<T> into a plain LiveForm<T>
const cs = profileChangeset({}, { name: "A", email: "" }, "validate");
const form = toForm(cs, { as: "profile", params: event });

// Or inspect raw changesets directly
const errors = visibleErrors(cs, event.profile);
const nameErr = fieldError(cs, "name", event.profile);
```
