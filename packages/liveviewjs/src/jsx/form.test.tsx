import { z } from "zod";
import {
  Checkbox,
  createFormFactory,
  ErrorTag,
  Form,
  Input,
  Select,
  Textarea,
} from "..";

const accountSchema = z.object({
  role: z.string().min(1, "please choose a role"),
  country: z.string().min(1, "country is required"),
  planId: z.number().int().min(1, "plan is required"),
  tags: z.array(z.string()).optional(),
  bio: z.string().min(5, "bio must be at least 5 characters"),
  agree: z.boolean().refine((v) => v === true, { message: "must accept terms" }),
});

describe("Typed TSX form components (<Select>, <Textarea>, <Checkbox>, and <Input> compatibility)", () => {
  const accountForm = createFormFactory(accountSchema, { as: "account" });

  describe("<Select>", () => {
    it("renders flat string options with selected matching and prompt", () => {
      const form = accountForm.empty({ role: "editor" });
      const htmlStr = (
        <Select
          for={form}
          name="role"
          label="Role"
          labelClass="form-label"
          wrapperClass="field"
          prompt="Select a role..."
          options={["viewer", "editor", "admin"]}
        />
      ).toString();

      expect(htmlStr).toBe(
        '<div class="field"><label for="account_role" class="form-label">Role</label><select id="account_role" name="account[role]"><option value="">Select a role...</option><option value="viewer">viewer</option><option value="editor" selected>editor</option><option value="admin">admin</option></select></div>'
      );
    });

    it("renders object options with string/numeric values, disabled options, and custom id", () => {
      const form = accountForm.empty({ planId: 2 });
      const htmlStr = (
        <Select
          for={form}
          name="planId"
          id="custom-plan"
          options={[
            { label: "Free", value: 1 },
            { label: "Pro", value: 2 },
            { label: "Enterprise (Contact us)", value: 3, disabled: true },
          ]}
          showError={false}
        />
      ).toString();

      expect(htmlStr).toBe(
        '<div><select id="custom-plan" name="account[planId]"><option value="1">Free</option><option value="2" selected>Pro</option><option value="3" disabled>Enterprise (Contact us)</option></select></div>'
      );
    });

    it("renders grouped { [group]: Option[] } optgroups with prompt and selected matching", () => {
      const form = accountForm.empty({ country: "de" });
      const htmlStr = (
        <Select
          for={form}
          name="country"
          label="Country"
          prompt="Choose country"
          options={{
            "North America": [
              { label: "United States", value: "us" },
              { label: "Canada", value: "ca", disabled: true },
            ],
            Europe: ["uk", { label: "Germany", value: "de" }],
          }}
        />
      ).toString();

      expect(htmlStr).toBe(
        '<div><label for="account_country">Country</label><select id="account_country" name="account[country]"><option value="">Choose country</option><optgroup label="North America"><option value="us">United States</option><option value="ca" disabled>Canada</option></optgroup><optgroup label="Europe"><option value="uk">uk</option><option value="de" selected>Germany</option></optgroup></select></div>'
      );
    });

    it("supports multiple selection matching array values", () => {
      const form = accountForm.empty({ tags: ["ts", "liveview"] });
      const htmlStr = (
        <Select
          for={form}
          name="tags"
          multiple
          options={[
            { label: "TypeScript", value: "ts" },
            { label: "Elixir", value: "elixir" },
            { label: "LiveView", value: "liveview" },
          ]}
        />
      ).toString();

      expect(htmlStr).toBe(
        '<div><select id="account_tags" name="account[tags]" multiple><option value="ts" selected>TypeScript</option><option value="elixir">Elixir</option><option value="liveview" selected>LiveView</option></select></div>'
      );
    });

    it("escapes XSS payloads in prompt, group labels, option labels, and option values", () => {
      const xssVal = '" onclick="alert(1)';
      const form = accountForm.empty({ country: xssVal });
      const htmlStr = (
        <Select
          for={form}
          name="country"
          prompt='<script>alert("p")</script>'
          options={{
            'Group "A" <img src=x>': [
              { label: "<b>Evil & Co</b>", value: xssVal },
            ],
          }}
        />
      ).toString();

      expect(htmlStr).not.toContain("<script>");
      expect(htmlStr).not.toContain("<img");
      expect(htmlStr).not.toContain("<b>");
      expect(htmlStr).toContain("&lt;script&gt;");
      expect(htmlStr).toContain('label="Group &quot;A&quot; &lt;img src=x&gt;"');
      expect(htmlStr).toContain('value="&quot; onclick=&quot;alert(1)" selected');
      expect(htmlStr).toContain("&lt;b&gt;Evil &amp; Co&lt;&#x2F;b&gt;");
    });

    it("renders validation errors honoring _unused_* suppression, alwaysRenderError, errorId, errorClass, and showError", () => {
      const validated = accountForm.validate({
        account: { role: "", _unused_role: "", country: "" },
      });

      // Untouched role suppresses error on validate
      expect(
        (<Select for={validated} name="role" options={["admin"]} />).toString()
      ).toBe(
        '<div><select id="account_role" name="account[role]"><option value="admin">admin</option></select></div>'
      );

      // alwaysRenderError renders empty span even when suppressed
      expect(
        (
          <Select
            for={validated}
            name="role"
            options={["admin"]}
            alwaysRenderError
            errorId="err-role"
          />
        ).toString()
      ).toBe(
        '<div><select id="account_role" name="account[role]"><option value="admin">admin</option></select><span id="err-role" class="invalid-feedback"></span></div>'
      );

      // Touched country displays error on validate
      expect(
        (
          <Select
            for={validated}
            name="country"
            options={["us"]}
            errorId="err-country"
            errorClass="field-err"
          />
        ).toString()
      ).toBe(
        '<div><select id="account_country" name="account[country]"><option value="us">us</option></select><span id="err-country" class="field-err">country is required</span></div>'
      );

      // On submit, untouched role reveals error; showError={false} suppresses it
      const submitted = accountForm.submit({
        account: { role: "", _unused_role: "", country: "us" },
      });
      expect(
        (<Select for={submitted} name="role" options={["admin"]} />).toString()
      ).toContain('<span class="invalid-feedback">please choose a role</span>');
      expect(
        (<Select for={submitted} name="role" options={["admin"]} showError={false} />).toString()
      ).not.toContain("please choose a role");
    });
  });

  describe("<Textarea>", () => {
    it("renders textarea with fieldAttrs, escapes HTML body safely, and shows errors", () => {
      const validated = accountForm.validate({
        account: { bio: "</textarea><script>xss()</script>" },
      });

      const rendered = (
        <Textarea
          for={validated}
          name="bio"
          label="Biography"
          labelClass="lbl"
          wrapperClass="wrap"
          rows={5}
          cols={40}
          placeholder="About you"
        />
      ).toString();

      expect(rendered).toBe(
        '<div class="wrap"><label for="account_bio" class="lbl">Biography</label><textarea id="account_bio" name="account[bio]" rows="5" cols="40" placeholder="About you">&lt;&#x2F;textarea&gt;&lt;script&gt;xss()&lt;&#x2F;script&gt;</textarea></div>'
      );

      const invalid = accountForm.submit({ account: { bio: "hi" } });
      expect((<Textarea for={invalid} name="bio" errorId="err-bio" />).toString()).toBe(
        '<div><textarea id="account_bio" name="account[bio]">hi</textarea><span id="err-bio" class="invalid-feedback">bio must be at least 5 characters</span></div>'
      );
    });
  });

  describe("<Checkbox>", () => {
    it("emits hidden value=\"false\" fallback before checkbox value=\"true\" and reflects boolean, string, and explicit checked states", () => {
      const uncheckedForm = accountForm.empty({ agree: false });
      expect(
        (
          <Checkbox
            for={uncheckedForm}
            name="agree"
            label="Accept Terms"
            labelClass="chk-lbl"
            wrapperClass="chk-wrap"
          />
        ).toString()
      ).toBe(
        '<div class="chk-wrap"><label for="account_agree" class="chk-lbl">Accept Terms</label><input type="hidden" name="account[agree]" value="false"><input id="account_agree" type="checkbox" name="account[agree]" value="true"></div>'
      );

      const checkedForm = accountForm.empty({ agree: true });
      expect((<Checkbox for={checkedForm} name="agree" label="Accept Terms" />).toString()).toBe(
        '<div><label for="account_agree">Accept Terms</label><input type="hidden" name="account[agree]" value="false"><input id="account_agree" type="checkbox" name="account[agree]" value="true" checked></div>'
      );

      // String coercion from form params ("false" / "0" unchecked; "true" checked)
      const strFalse = accountForm.validate({ account: { agree: "false" } });
      expect((<Checkbox for={strFalse} name="agree" showError={false} />).toString()).not.toContain(
        " checked"
      );

      const strTrue = accountForm.validate({ account: { agree: "true" } });
      expect((<Checkbox for={strTrue} name="agree" showError={false} />).toString()).toContain(
        " checked"
      );

      // Explicit checked override takes precedence over form.data[name]
      expect(
        (<Checkbox for={uncheckedForm} name="agree" checked={true} showError={false} />).toString()
      ).toContain(" checked");
      expect(
        (<Checkbox for={checkedForm} name="agree" checked={false} showError={false} />).toString()
      ).not.toContain(" checked");

      // Validation error on submit
      const invalidSubmit = accountForm.submit({ account: { agree: false } });
      expect(
        (<Checkbox for={invalidSubmit} name="agree" errorId="err-agree" />).toString()
      ).toContain('<span id="err-agree" class="invalid-feedback">must accept terms</span>');
    });
  });

  describe("Backwards compatibility with <Input>, <Form>, and <ErrorTag>", () => {
    it("keeps <Input type=\"textarea\"> and <Input type=\"checkbox\"> output byte-for-byte identical to <Textarea> and <Checkbox>", () => {
      const form = accountForm.submit({
        account: { bio: "x<y", agree: true },
      });

      expect(
        (<Input for={form} name="bio" type="textarea" label="Bio" rows={3} errorId="b-err" />).toString()
      ).toBe(
        (<Textarea for={form} name="bio" label="Bio" rows={3} errorId="b-err" />).toString()
      );

      expect(
        (<Input for={form} name="agree" type="checkbox" label="Agree" errorId="a-err" />).toString()
      ).toBe(
        (<Checkbox for={form} name="agree" label="Agree" errorId="a-err" />).toString()
      );

      // Full <Form> composition with <Select>, <Textarea>, <Checkbox>, <ErrorTag>
      const composed = (
        <Form for={form} csrfToken="tok-123" phx-submit="save">
          <Select for={form} name="role" options={["admin", "member"]} />
          <Textarea for={form} name="bio" showError={false} />
          <ErrorTag for={form} name="bio" />
          <Checkbox for={form} name="agree" />
        </Form>
      ).toString();
      expect(composed).toContain('<input type="hidden" name="_csrf_token" value="tok-123">');
      expect(composed).toContain('<select id="account_role" name="account[role]">');
      expect(composed).toContain('<textarea id="account_bio" name="account[bio]">x&lt;y</textarea>');
      expect(composed).toContain('<span>bio must be at least 5 characters</span>');
      expect(composed).toContain('<input type="hidden" name="account[agree]" value="false">');
    });
  });
});
