import { createFormFactory, createLiveView, LiveForm } from "liveviewjs";
import { z } from "zod";

const profileSchema = z.object({
  name: z
    .string()
    .refine((val) => val.trim().length >= 2, { message: "must be at least 2 characters" }),
  email: z
    .string()
    .refine((val) => val.includes("@"), { message: "must be a valid email" }),
});

type Profile = z.infer<typeof profileSchema>;

const profileForm = createFormFactory(profileSchema, { as: "profile" });

export type FormsValidationContext = {
  connection: "connected" | "disconnected";
  form: LiveForm<Profile>;
  status: string;
  savedSummary: string;
};

export type FormsValidationEvents =
  | { type: "validate"; profile?: Record<string, unknown> }
  | { type: "recover"; profile?: Record<string, unknown> }
  | { type: "save"; profile?: Record<string, unknown> };

export const formsValidationLiveView = createLiveView<FormsValidationContext, FormsValidationEvents>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      form: profileForm.empty(),
      status: "idle",
      savedSummary: "none",
    });
  },
  handleEvent(event, socket) {
    if (event.type === "validate" || event.type === "recover") {
      const form = profileForm.validate(event);
      const prefix = event.type === "validate" ? "validated" : "recovered";
      socket.assign({ form, status: `${prefix}:${form.data.name ?? ""}` });
    } else if (event.type === "save") {
      const form = profileForm.submit(event);
      if (form.result) {
        socket.assign({
          form,
          status: "saved",
          savedSummary: `${form.result.name} <${form.result.email}>`,
        });
      } else {
        socket.assign({ form, status: "invalid-submit" });
      }
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="forms.validation-and-recovery">
        <h1>Forms validation and recovery</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="form-status" data-oracle-state="status">
          {ctx.status}
        </p>
        <p id="saved-summary" data-oracle-state="savedSummary">
          {ctx.savedSummary}
        </p>
        <form id="profile-form" phx-change="validate" phx-auto-recover="recover" phx-submit="save">
          <label htmlFor="profile-name">Name</label>
          <input id="profile-name" type="text" name="profile[name]" value={ctx.form.data.name ?? ""} />
          <span id="error-name" data-oracle-state="nameError">
            {ctx.form.errors.name ?? ""}
          </span>
          <label htmlFor="profile-email">Email</label>
          <input id="profile-email" type="email" name="profile[email]" value={ctx.form.data.email ?? ""} />
          <span id="error-email" data-oracle-state="emailError">
            {ctx.form.errors.email ?? ""}
          </span>
          <button id="save-profile" type="submit">
            Save
          </button>
        </form>
      </main>
    );
  },
});
