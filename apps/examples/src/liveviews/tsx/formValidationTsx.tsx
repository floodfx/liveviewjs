import {
  createLiveView,
  CsrfInput,
  fieldError,
  LiveViewChangeset,
  newChangesetFactory,
} from "liveviewjs";
import { z } from "zod";

const contactSchema = z.object({
  name: z.string().min(2, "must be at least 2 characters"),
  email: z.string().refine((val) => val.includes("@"), "must be a valid email"),
});

type Contact = z.infer<typeof contactSchema>;

const contactChangeset = newChangesetFactory<Contact>(contactSchema);

type ContactParams = {
  name?: string;
  email?: string;
  _unused_name?: string;
  _unused_email?: string;
};

export type FormValidationContext = {
  changeset: LiveViewChangeset<Contact>;
  formParams?: ContactParams;
  saved?: Contact;
};

export type FormValidationEvents =
  | { type: "validate"; contact?: ContactParams }
  | { type: "save"; contact?: ContactParams };

export const tsxFormValidationLiveView = createLiveView<
  FormValidationContext,
  FormValidationEvents
>({
  mount(socket) {
    socket.assign({
      changeset: contactChangeset({}, {}),
    });
  },
  handleEvent(event, socket) {
    if (event.type === "validate") {
      const contact = event.contact ?? {};
      socket.assign({
        changeset: contactChangeset({}, { name: contact.name ?? "", email: contact.email ?? "" }, "validate"),
        formParams: contact,
      });
    } else if (event.type === "save") {
      const contact = event.contact ?? {};
      const next = contactChangeset({}, { name: contact.name ?? "", email: contact.email ?? "" }, "save");
      if (next.valid) {
        socket.assign({
          changeset: contactChangeset({}, {}),
          formParams: undefined,
          saved: next.data as Contact,
        });
      } else {
        socket.assign({
          changeset: next,
          formParams: contact,
        });
      }
    }
  },
  render(ctx, meta) {
    const nameErr = fieldError(ctx.changeset, "name", ctx.formParams);
    const emailErr = fieldError(ctx.changeset, "email", ctx.formParams);
    return (
      <main id="tsx-form-validation">
        <h1>Contact Form</h1>
        <form id="contact-form" phx-change="validate" phx-auto-recover="validate" phx-submit="save">
          <CsrfInput token={meta.csrfToken} />
          <div>
            <label htmlFor="contact-name">Name</label>
            <input
              id="contact-name"
              type="text"
              name="contact[name]"
              value={ctx.changeset.data.name ?? ""}
            />
            {nameErr && <span class="error">{nameErr}</span>}
          </div>
          <div>
            <label htmlFor="contact-email">Email</label>
            <input
              id="contact-email"
              type="email"
              name="contact[email]"
              value={ctx.changeset.data.email ?? ""}
            />
            {emailErr && <span class="error">{emailErr}</span>}
          </div>
          <button type="submit">Save Contact</button>
        </form>
        {ctx.saved && (
          <p id="saved-contact">
            Saved: {ctx.saved.name} ({ctx.saved.email})
          </p>
        )}
      </main>
    );
  },
});
