import { createFormFactory, createLiveView, Form, Input, LiveForm } from "liveviewjs";
import { z } from "zod";

const contactSchema = z.object({
  name: z.string().min(2, "must be at least 2 characters"),
  email: z.string().refine((val) => val.includes("@"), "must be a valid email"),
});

type Contact = z.infer<typeof contactSchema>;

export const contactForm = createFormFactory(contactSchema, { as: "contact" });

export type ContactContext = {
  form: LiveForm<Contact>;
  saved?: Contact;
};

export type ContactEvents =
  | { type: "validate"; contact?: Record<string, unknown> }
  | { type: "save"; contact?: Record<string, unknown> };

export const tsxFormValidationLiveView = createLiveView<ContactContext, ContactEvents>({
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
      <main id="tsx-form-validation" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1>Contact Form</h1>
        <Form
          id="contact-form"
          for={ctx.form}
          csrfToken={meta.csrfToken}
          novalidate
          phx-change="validate"
          phx-auto-recover="validate"
          phx-submit="save"
          className="flex max-w-lg flex-col gap-4"
        >
          <Input for={ctx.form} name="name" label="Name" />
          <Input for={ctx.form} name="email" type="email" label="Email" />
          <div>
            <button type="submit">Save Contact</button>
          </div>
        </Form>
        {ctx.saved && (
          <p
            id="saved-contact"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
          >
            Saved: {ctx.saved.name} ({ctx.saved.email})
          </p>
        )}
      </main>
    );
  },
});
