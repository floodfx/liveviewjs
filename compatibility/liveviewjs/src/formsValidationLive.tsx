import { createLiveView, fieldError, LiveViewChangeset, newChangesetFactory } from "liveviewjs";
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

const profileChangeset = newChangesetFactory<Profile>(profileSchema);

export type FormsValidationContext = {
  connection: "connected" | "disconnected";
  changeset: LiveViewChangeset<Profile>;
  name: string;
  email: string;
  nameError: string;
  emailError: string;
  status: string;
  savedSummary: string;
};

type ProfileFormParams = {
  name?: string;
  email?: string;
  _unused_name?: string;
  _unused_email?: string;
};

export type FormsValidationEvents =
  | { type: "validate"; profile?: ProfileFormParams }
  | { type: "recover"; profile?: ProfileFormParams }
  | { type: "save"; profile?: ProfileFormParams };

function applyValidation(
  profileParams: ProfileFormParams | undefined,
  prefix: "validated" | "recovered"
): Partial<FormsValidationContext> {
  const name = profileParams?.name ?? "";
  const email = profileParams?.email ?? "";
  const changeset = profileChangeset({}, { name, email }, "validate");
  return {
    changeset,
    name,
    email,
    nameError: fieldError(changeset, "name", profileParams) ?? "",
    emailError: fieldError(changeset, "email", profileParams) ?? "",
    status: `${prefix}:${name}`,
  };
}

export const formsValidationLiveView = createLiveView<FormsValidationContext, FormsValidationEvents>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      changeset: profileChangeset({}, {}),
      name: "",
      email: "",
      nameError: "",
      emailError: "",
      status: "idle",
      savedSummary: "none",
    });
  },
  handleEvent(event, socket) {
    if (event.type === "validate") {
      socket.assign(applyValidation(event.profile, "validated"));
    } else if (event.type === "recover") {
      socket.assign(applyValidation(event.profile, "recovered"));
    } else if (event.type === "save") {
      const name = event.profile?.name ?? "";
      const email = event.profile?.email ?? "";
      const changeset = profileChangeset({}, { name, email }, "save");
      if (changeset.valid) {
        socket.assign({
          changeset,
          name,
          email,
          nameError: "",
          emailError: "",
          status: "saved",
          savedSummary: `${name} <${email}>`,
        });
      } else {
        socket.assign({
          changeset,
          name,
          email,
          nameError: fieldError(changeset, "name") ?? "",
          emailError: fieldError(changeset, "email") ?? "",
          status: "invalid-submit",
        });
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
          <input id="profile-name" type="text" name="profile[name]" value={ctx.name} />
          <span id="error-name" data-oracle-state="nameError">
            {ctx.nameError}
          </span>
          <label htmlFor="profile-email">Email</label>
          <input id="profile-email" type="email" name="profile[email]" value={ctx.email} />
          <span id="error-email" data-oracle-state="emailError">
            {ctx.emailError}
          </span>
          <button id="save-profile" type="submit">
            Save
          </button>
        </form>
      </main>
    );
  },
});
