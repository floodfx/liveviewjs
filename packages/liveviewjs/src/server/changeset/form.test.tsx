import {
  bindInputs,
  createFormFactory,
  ErrorTag,
  fieldAttrs,
  Form,
  Input,
  LiveForm,
  newChangesetFactory,
  toForm,
} from "liveviewjs";
import { z } from "zod";

const profileSchema = z.object({
  name: z
    .string()
    .refine((val) => val.trim().length >= 2, { message: "must be at least 2 characters" }),
  email: z
    .string()
    .refine((val) => val.includes("@"), { message: "must be a valid email" }),
  bio: z.string().optional(),
  agree: z.boolean().optional(),
});

type Profile = z.infer<typeof profileSchema>;

describe("LiveForm, createFormFactory, toForm, bindInputs, and typed TSX form components", () => {
  describe("createFormFactory", () => {
    const profileForm = createFormFactory(profileSchema, { as: "profile" });

    it("initializes empty() with inferred non-optional string defaults and clean state", () => {
      const form = profileForm.empty();
      expect(form.as).toBe("profile");
      expect(form.action).toBeUndefined();
      expect(form.data).toEqual({ name: "", email: "" });
      expect(form.errors).toEqual({});
      expect(form.allErrors).toEqual({
        name: "must be at least 2 characters",
        email: "must be a valid email",
      });
      expect(form.valid).toBe(true);
      expect(form.submitted).toBe(false);
      expect(form.result).toBeUndefined();

      // Custom defaults and initial overrides
      const withDefaults = createFormFactory(profileSchema, {
        as: "profile",
        defaults: { name: "Default Name" },
      });
      expect(withDefaults.empty().data).toEqual({ name: "Default Name", email: "" });
      expect(withDefaults.empty({ email: "a@b.com" }).data).toEqual({
        name: "Default Name",
        email: "a@b.com",
      });
    });

    it("unwraps outer ZodEffects and field ZodEffects/ZodDefault/ZodNullable without defaulting ZodOptional", () => {
      const complexSchema = z
        .object({
          required: z.string().min(1),
          refined: z.string().refine((v) => v.length > 0),
          nullableStr: z.string().nullable(),
          defaultedStr: z.string().default("guest"),
          optionalStr: z.string().optional(),
          optionalNullableStr: z.string().optional().nullable(),
          count: z.number(),
        })
        .refine((v) => v.required.length >= 0);

      const factory = createFormFactory(complexSchema);
      const empty = factory.empty();
      expect(empty.data).toEqual({
        required: "",
        refined: "",
        nullableStr: "",
        defaultedStr: "",
      });
      expect("optionalStr" in empty.data).toBe(false);
      expect("optionalNullableStr" in empty.data).toBe(false);
      expect("count" in empty.data).toBe(false);
    });

    it("validate() unwraps full events and scoped params, strips Phoenix metadata, and filters _unused_* errors", () => {
      // Full phx-change event payload
      const fullEvent = {
        type: "validate",
        profile: {
          name: "A",
          email: "",
          _unused_email: "",
          _csrf_token: "tok-1",
          _target: ["profile", "name"],
        },
        _target: ["profile", "name"],
      };

      const fromFull = profileForm.validate(fullEvent);
      expect(fromFull.action).toBe("validate");
      expect(fromFull.valid).toBe(false);
      expect(fromFull.submitted).toBe(false);
      expect(fromFull.result).toBeUndefined();
      expect(fromFull.data).toEqual({ name: "A", email: "" });
      expect("_unused_email" in fromFull.data).toBe(false);
      expect("_csrf_token" in fromFull.data).toBe(false);
      expect("_target" in fromFull.data).toBe(false);
      // Untouched email error hidden in errors, preserved in allErrors
      expect(fromFull.errors).toEqual({ name: "must be at least 2 characters" });
      expect(fromFull.allErrors).toEqual({
        name: "must be at least 2 characters",
        email: "must be a valid email",
      });

      // Already-scoped event.profile payload
      const fromScoped = profileForm.validate(fullEvent.profile);
      expect(fromScoped.errors).toEqual({ name: "must be at least 2 characters" });
      expect(fromScoped.allErrors).toEqual(fromFull.allErrors);

      // Valid validate populates result but keeps submitted=false
      const validValidate = profileForm.validate({
        profile: { name: "Alice", email: "alice@example.com" },
      });
      expect(validValidate.valid).toBe(true);
      expect(validValidate.submitted).toBe(false);
      expect(validValidate.errors).toEqual({});
      expect(validValidate.result).toEqual({ name: "Alice", email: "alice@example.com" });
    });

    it("submit() reveals all errors even if _unused_* is present and populates submitted/result only when valid", () => {
      const invalidSubmit = profileForm.submit({
        type: "save",
        profile: {
          name: "Alice",
          email: "",
          _unused_email: "",
        },
      });
      expect(invalidSubmit.action).toBe("submit");
      expect(invalidSubmit.valid).toBe(false);
      expect(invalidSubmit.submitted).toBe(false);
      expect(invalidSubmit.result).toBeUndefined();
      // Even though _unused_email was present, submit reveals all errors
      expect(invalidSubmit.errors).toEqual({ email: "must be a valid email" });
      expect(invalidSubmit.allErrors).toEqual({ email: "must be a valid email" });

      const validSubmit = profileForm.submit({
        profile: { name: "Alice", email: "alice@example.com" },
      });
      expect(validSubmit.action).toBe("submit");
      expect(validSubmit.valid).toBe(true);
      expect(validSubmit.submitted).toBe(true);
      expect(validSubmit.errors).toEqual({});
      expect(validSubmit.result).toEqual({ name: "Alice", email: "alice@example.com" });
    });

    it("produces 100% plain structuredClone-safe LiveForm objects across empty(), validate(), and submit()", () => {
      const empty = profileForm.empty();
      const validated = profileForm.validate({
        profile: { name: "A", email: "", _unused_email: "" },
      });
      const submitted = profileForm.submit({
        profile: { name: "Alice", email: "alice@example.com" },
      });

      expect(structuredClone(empty)).toEqual(empty);
      expect(structuredClone(validated)).toEqual(validated);
      expect(structuredClone(submitted)).toEqual(submitted);

      expect(JSON.parse(JSON.stringify(submitted))).toEqual({
        as: "profile",
        action: "submit",
        data: { name: "Alice", email: "alice@example.com" },
        errors: {},
        allErrors: {},
        valid: true,
        submitted: true,
        result: { name: "Alice", email: "alice@example.com" },
        changeset: {
          action: "submit",
          changes: { name: "Alice", email: "alice@example.com" },
          data: { name: "Alice", email: "alice@example.com" },
          valid: true,
        },
      });
    });
  });

  describe("toForm with newChangesetFactory", () => {
    const profileChangeset = newChangesetFactory<Profile>(profileSchema);

    it("wraps raw changesets across untouched, validate, save, and custom actions", () => {
      const untouched = toForm(profileChangeset({}, {}), { as: "profile" });
      expect(untouched.action).toBeUndefined();
      expect(untouched.errors).toEqual({});
      expect(untouched.valid).toBe(true);
      expect(untouched.submitted).toBe(false);
      expect(untouched.result).toBeUndefined();

      const validated = toForm(
        profileChangeset({}, { name: "A", email: "" }, "validate"),
        {
          as: "profile",
          params: { profile: { name: "A", email: "", _unused_email: "" } },
        }
      );
      expect(validated.errors).toEqual({ name: "must be at least 2 characters" });
      expect(validated.allErrors).toEqual({
        name: "must be at least 2 characters",
        email: "must be a valid email",
      });
      expect(validated.submitted).toBe(false);

      const savedValid = toForm(
        profileChangeset({}, { name: "Alice", email: "alice@example.com" }, "save"),
        { as: "profile" }
      );
      expect(savedValid.submitted).toBe(true);
      expect(savedValid.result).toEqual({ name: "Alice", email: "alice@example.com" });

      const updatedValid = toForm(
        profileChangeset({}, { name: "Alice", email: "alice@example.com" }, "update")
      );
      expect(updatedValid.as).toBeUndefined();
      expect(updatedValid.submitted).toBe(false);
      expect(updatedValid.result).toEqual({ name: "Alice", email: "alice@example.com" });
    });
  });

  describe("fieldAttrs and bindInputs", () => {
    it("computes namespaced and flat attributes and merges overrides without duplicate attributes", () => {
      const namespaced = createFormFactory(profileSchema, { as: "profile" }).validate({
        profile: { name: "Alice", email: "alice@example.com" },
      });
      expect(fieldAttrs(namespaced, "email")).toEqual({
        id: "profile_email",
        name: "profile[email]",
        value: "alice@example.com",
      });

      const input = bindInputs(namespaced);
      const rendered = <input type="email" {...input("email", { id: "profile-email", required: true })} />;
      const htmlStr = rendered.toString();
      expect(htmlStr).toBe(
        '<input type="email" id="profile-email" name="profile[email]" value="alice@example.com" required>'
      );
      expect(htmlStr.match(/\bid=/g)?.length).toBe(1);

      const flatForm = createFormFactory(profileSchema).empty();
      expect(fieldAttrs(flatForm, "name")).toEqual({
        id: "name",
        name: "name",
        value: "",
      });
    });
  });

  describe("Typed TSX <Form>, <Input>, and <ErrorTag>", () => {
    const profileForm = createFormFactory(profileSchema, { as: "profile" });

    it("renders <Form> with optional csrfToken and never leaks a `for` attribute", () => {
      const form = profileForm.empty();
      const withCsrf = (
        <Form id="profile-form" for={form} csrfToken="csrf-xyz" phx-change="validate" phx-submit="save">
          <button type="submit">Save</button>
        </Form>
      ).toString();
      expect(withCsrf).toBe(
        '<form id="profile-form" phx-change="validate" phx-submit="save"><input type="hidden" name="_csrf_token" value="csrf-xyz"><button type="submit">Save</button></form>'
      );
      expect(withCsrf).not.toContain(' for="');

      const withoutCsrf = (
        <Form id="plain-form" for={form}>
          <p>Inside</p>
        </Form>
      ).toString();
      expect(withoutCsrf).toBe('<form id="plain-form"><p>Inside</p></form>');
    });

    it("renders <ErrorTag> conditionally by default, always when alwaysRender is set, with no surprise classes", () => {
      const cleanForm = profileForm.empty();
      expect((<ErrorTag for={cleanForm} name="name" />).toString()).toBe("");
      expect(
        (<ErrorTag for={cleanForm} name="name" id="error-name" data-oracle-state="nameError" alwaysRender />).toString()
      ).toBe('<span id="error-name" data-oracle-state="nameError"></span>');

      const invalidForm = profileForm.submit({ profile: { name: "A", email: "" } });
      expect((<ErrorTag for={invalidForm} name="name" />).toString()).toBe(
        "<span>must be at least 2 characters</span>"
      );
      expect((<ErrorTag for={invalidForm} name="email" class="field-error" />).toString()).toBe(
        '<span class="field-error">must be a valid email</span>'
      );
    });

    it("renders <Input> with label, wrapperClass, _unused_* suppression vs submit display, alwaysRenderError, textarea, and checkbox", () => {
      const validated = profileForm.validate({
        profile: { name: "A", email: "", _unused_email: "", bio: "Hello <world>", agree: false },
      });

      const nameField = (
        <Input
          for={validated}
          name="name"
          label="Full Name"
          labelClass="lbl"
          wrapperClass="field"
          errorId="err-name"
        />
      ).toString();
      expect(nameField).toBe(
        '<div class="field"><label for="profile_name" class="lbl">Full Name</label><input id="profile_name" type="text" name="profile[name]" value="A"><span id="err-name" class="invalid-feedback">must be at least 2 characters</span></div>'
      );

      // Untouched email suppresses error on validate
      const emailOnValidate = (
        <Input for={validated} name="email" type="email" label="Email" />
      ).toString();
      expect(emailOnValidate).toBe(
        '<div><label for="profile_email">Email</label><input id="profile_email" type="email" name="profile[email]" value=""></div>'
      );

      // alwaysRenderError renders empty span even when suppressed
      const emailAlwaysErr = (
        <Input for={validated} name="email" type="email" alwaysRenderError errorId="email-err" />
      ).toString();
      expect(emailAlwaysErr).toBe(
        '<div><input id="profile_email" type="email" name="profile[email]" value=""><span id="email-err" class="invalid-feedback"></span></div>'
      );

      // On submit, untouched email error is displayed
      const submitted = profileForm.submit({
        profile: { name: "Alice", email: "", _unused_email: "" },
      });
      const emailOnSubmit = (
        <Input for={submitted} name="email" type="email" label="Email" errorClass="error" />
      ).toString();
      expect(emailOnSubmit).toBe(
        '<div><label for="profile_email">Email</label><input id="profile_email" type="email" name="profile[email]" value=""><span class="error">must be a valid email</span></div>'
      );

      // showError={false} omits ErrorTag even when invalid
      const noErr = (<Input for={submitted} name="email" showError={false} />).toString();
      expect(noErr).toBe('<div><input id="profile_email" type="text" name="profile[email]" value=""></div>');

      // type="textarea" escapes text content and omits type attribute
      const bioField = (
        <Input for={validated} name="bio" type="textarea" label="Bio" rows={4} />
      ).toString();
      expect(bioField).toBe(
        '<div><label for="profile_bio">Bio</label><textarea id="profile_bio" name="profile[bio]" rows="4">Hello &lt;world&gt;</textarea></div>'
      );

      // type="checkbox" emits hidden false fallback and reflects boolean + string checked states
      const uncheckedBox = (
        <Input for={validated} name="agree" type="checkbox" label="Agree" />
      ).toString();
      expect(uncheckedBox).toBe(
        '<div><label for="profile_agree">Agree</label><input type="hidden" name="profile[agree]" value="false"><input id="profile_agree" type="checkbox" name="profile[agree]" value="true"></div>'
      );

      const checkedForm: LiveForm<Profile> = profileForm.empty({ agree: true });
      const checkedBox = (
        <Input for={checkedForm} name="agree" type="checkbox" label="Agree" />
      ).toString();
      expect(checkedBox).toBe(
        '<div><label for="profile_agree">Agree</label><input type="hidden" name="profile[agree]" value="false"><input id="profile_agree" type="checkbox" name="profile[agree]" value="true" checked></div>'
      );

      // String "false" from hidden fallback stays unchecked; "true" is checked
      const stringFalseForm = profileForm.validate({
        profile: { name: "Alice", email: "a@b.com", agree: "false" },
      });
      expect(
        (<Input for={stringFalseForm} name="agree" type="checkbox" showError={false} />).toString()
      ).not.toContain(" checked");

      const stringTrueForm = profileForm.validate({
        profile: { name: "Alice", email: "a@b.com", agree: "true" },
      });
      expect(
        (<Input for={stringTrueForm} name="agree" type="checkbox" showError={false} />).toString()
      ).toContain(" checked");
    });
  });
});
