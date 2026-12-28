---
sidebar_position: 3
---

# Expand Your LiveView

Once your first route is running, LiveViewJS gives you cohesive full-stack primitives out of the box without adding client-side frameworks.

## Add Typed Form Validation

Use `createFormFactory` with Zod plus `<Form>`, `<Input>`, and `<ErrorTag>`:

```tsx
import {
  createFormFactory,
  createLiveView,
  Form,
  Input,
  type LiveForm,
} from "liveviewjs";
import { z } from "zod";

const noteSchema = z.object({
  title: z.string().min(3, "Title must be at least 3 characters"),
});

type Note = z.infer<typeof noteSchema>;
const noteForm = createFormFactory(noteSchema, { as: "note" });

export const notesLiveView = createLiveView<
  { form: LiveForm<Note>; notes: Note[] },
  | { type: "validate"; note?: Record<string, unknown> }
  | { type: "save"; note?: Record<string, unknown> }
>({
  mount(socket) {
    socket.assign({ form: noteForm.empty(), notes: [] });
  },
  handleEvent(event, socket) {
    if (event.type === "validate") {
      socket.assign({ form: noteForm.validate(event) });
    } else if (event.type === "save") {
      const form = noteForm.submit(event);
      if (form.result) {
        socket.assign({
          form: noteForm.empty(),
          notes: [...socket.context.notes, form.result],
        });
      } else {
        socket.assign({ form });
      }
    }
  },
  render(ctx, meta) {
    return (
      <section>
        <h1>Notes</h1>
        <Form
          for={ctx.form}
          csrfToken={meta.csrfToken}
          phx-change="validate"
          phx-auto-recover="validate"
          phx-submit="save"
        >
          <Input for={ctx.form} name="title" label="Note title" />
          <button type="submit">Add Note</button>
        </Form>
        <ul>
          {ctx.notes.map((n) => (
            <li>{n.title}</li>
          ))}
        </ul>
      </section>
    );
  },
});
```

## Load Async Data Without Blocking Mount

Use `socket.assignAsync` and `<AsyncResult>` to stream loading and settled states automatically:

```tsx
import { AsyncResult, createLiveView } from "liveviewjs";

export const profileView = createLiveView<{
  user: AsyncResult<{ name: string }>;
}>({
  mount(socket) {
    socket.assignAsync("user", async () => ({ name: "Ada Lovelace" }));
  },
  render(ctx) {
    return (
      <AsyncResult
        of={ctx.user}
        loading={<p>Loading...</p>}
        failed={(err) => <p>{err}</p>}
      >
        {(user) => <p>Signed in as {user.name}</p>}
      </AsyncResult>
    );
  },
});
```

## Instant Client Interactions with `JS` Commands

Use `JS` commands for instant client-side transitions without waiting for a server round-trip:

```tsx
import { JS } from "liveviewjs";

<button type="button" phx-click={JS.toggle({ to: "#help-panel" })}>
  Toggle Help
</button>;
```

Next, try running all 13 live TSX demos in [Run the Examples](run-examples.md).
