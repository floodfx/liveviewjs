import React, { useMemo, useRef, useState } from "react";
import Link from "@docusaurus/Link";
import { Highlight, type PrismTheme } from "prism-react-renderer";
import { z } from "zod";
import prismEditorialTheme from "@site/src/prismEditorialTheme";
import CodeSnippet from "./CodeSnippet";
import styles from "../../pages/index.module.css";

interface SchemaPreset {
  id: "strict" | "work-email" | "seat-limit";
  label: string;
  code: string;
}

const EDITOR_THEME: PrismTheme = {
  ...(prismEditorialTheme as PrismTheme),
  plain: {
    ...(prismEditorialTheme as PrismTheme).plain,
    backgroundColor: "transparent",
  },
};

const SCHEMA_PRESETS: readonly SchemaPreset[] = [
  {
    id: "work-email",
    label: "EMAIL",
    code: `const schema = z.object({
  username: z.string()
    .min(4, "at least 4 chars")
    .regex(/^[a-z0-9_]+$/, "slug chars"),
  email: z.string()
    .email("valid email required")
    .refine(
      (v) => v.endsWith("@company.com"),
      "use @company.com"
    ),
  seats: z.number()
    .int("whole number only")
    .min(1, "minimum 1 seat")
    .max(50, "max 50 seats"),
});`,
  },
  {
    id: "strict",
    label: "STRICT",
    code: `const schema = z.object({
  username: z.string()
    .min(8, "at least 8 chars")
    .regex(/^[a-z0-9-]+$/, "slug only"),
  email: z.string()
    .email("valid email required"),
  seats: z.number()
    .int("whole number only")
    .min(5, "minimum 5 seats")
    .max(25, "max 25 seats"),
});`,
  },
  {
    id: "seat-limit",
    label: "SEAT LIMIT",
    code: `const schema = z.object({
  username: z.string()
    .min(3, "at least 3 chars"),
  email: z.string()
    .email("valid email required"),
  seats: z.number()
    .int("whole number only")
    .min(1, "minimum 1 seat")
    .max(10, "contact sales for 10+"),
});`,
  },
];

const FORM_SNIPPET = `import { schema } from "./schema";

const form = createFormFactory(schema);

handleEvent(event, socket) {
  const cs = form.validate(event.params);
  if (event.type === "submit" && cs.valid) {
    return createWorkspace(cs.data);
  }
  socket.assign({ form: cs });
}`;

function compileZodSchema(source: string): { schema: z.ZodTypeAny | null; error: string | null } {
  try {
    const cleaned = source.trim().replace(/^\s*export\s+(const|let|var)\s+/, "$1 ");
    let fn: Function;
    if (/\b(const|let|var)\s+schema\b/.test(cleaned)) {
      fn = new Function(
        "z",
        `"use strict"; ${cleaned};\nreturn typeof schema !== "undefined" ? schema : null;`
      );
    } else {
      fn = new Function("z", `"use strict"; return (${cleaned.replace(/;\s*$/, "")});`);
    }
    const candidate = fn(z);
    if (!candidate || typeof candidate.safeParse !== "function") {
      return {
        schema: null,
        error: "Define `const schema = z.object({...});` or return a Zod schema.",
      };
    }
    return { schema: candidate as z.ZodTypeAny, error: null };
  } catch (err) {
    return {
      schema: null,
      error: err instanceof Error ? err.message : "Invalid schema syntax",
    };
  }
}

export default function FormValidationSection(): JSX.Element {
  const [activePreset, setActivePreset] = useState<SchemaPreset["id"]>("work-email");
  const [schemaCode, setSchemaCode] = useState(SCHEMA_PRESETS[0].code);
  const [values, setValues] = useState({
    username: "alex_dev",
    email: "alex@gmail.com",
    seats: "12",
  });
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const lastValidSchemaRef = useRef<z.ZodTypeAny>(
    compileZodSchema(SCHEMA_PRESETS[0].code).schema ??
      z.object({
        username: z.string().min(4),
        email: z.string().email(),
        seats: z.number().int().min(1),
      })
  );

  const compiled = useMemo(() => {
    const result = compileZodSchema(schemaCode);
    if (result.schema) {
      lastValidSchemaRef.current = result.schema;
      return { schema: result.schema, syntaxError: null };
    }
    return { schema: lastValidSchemaRef.current, syntaxError: result.error };
  }, [schemaCode]);

  const validation = useMemo(() => {
    const numericSeats = values.seats.trim() === "" ? Number.NaN : Number(values.seats);
    const parsed = compiled.schema.safeParse({
      username: values.username,
      email: values.email,
      seats: numericSeats,
    });
    if (parsed.success) {
      return { valid: true, errors: {} as Record<string, string> };
    }
    const errors: Record<string, string> = {};
    if (parsed.success === false) {
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? "form");
        if (!errors[field]) {
          errors[field] = issue.message;
        }
      }
    }
    return { valid: false, errors };
  }, [compiled.schema, values]);

  const lineCount = useMemo(() => schemaCode.split("\n").length, [schemaCode]);

  const syncScroll = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = textarea.scrollTop;
      highlightRef.current.scrollLeft = textarea.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = textarea.scrollTop;
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab") return;
    event.preventDefault();
    const textarea = event.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const next = `${schemaCode.slice(0, start)}  ${schemaCode.slice(end)}`;
    setSchemaCode(next);
    setSubmittedMsg(null);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.selectionStart = start + 2;
      textareaRef.current.selectionEnd = start + 2;
    });
  };

  const selectPreset = (preset: SchemaPreset) => {
    setActivePreset(preset.id);
    setSchemaCode(preset.code);
    setSubmittedMsg(null);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!validation.valid) {
      setSubmittedMsg(null);
      return;
    }
    setSubmittedMsg(`Workspace created for ${values.username} (${values.seats} seats).`);
  };

  return (
    <section id="form-validation" className={styles.editorialSection}>
      <div className={`${styles.container} ${styles.editorialGrid}`}>
        <div className={styles.rail}>
          <h2 className={styles.railTitle}>FORM VALIDATION</h2>
          <p className={styles.railCopy}>
            Validate with one Zod schema on the server. Errors stream as the user types and invalid
            submits are blocked automatically.
          </p>
          <Link className={styles.railLink} to="/docs/forms-and-changesets/overview">
            forms docs ↗
          </Link>
        </div>

        <div className={styles.stage}>
          <p className={styles.microPrompt}>
            <span className={styles.promptCaret}>▸</span>
            edit the Zod rules on the left, then type in the form on the right.
          </p>

          <div className={styles.splitStage}>
            <div className={styles.terminalPane}>
              <div className={styles.paneLabelRow}>
                <span>schema.ts</span>
                <div className={styles.presetPills}>
                  {SCHEMA_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={styles.presetPill}
                      aria-pressed={activePreset === preset.id}
                      onClick={() => selectPreset(preset)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.editorBox}>
                <div ref={gutterRef} className={styles.editorGutter} aria-hidden="true">
                  {Array.from({ length: lineCount }, (_, idx) => (
                    <div key={idx + 1} className={styles.editorGutterLine}>
                      {idx + 1}
                    </div>
                  ))}
                </div>

                <div className={styles.schemaEditorWrap}>
                  <Highlight theme={EDITOR_THEME} code={schemaCode} language="ts">
                    {({ tokens, getLineProps, getTokenProps }) => (
                      <pre
                        ref={highlightRef}
                        className={styles.schemaEditorPre}
                        aria-hidden="true"
                      >
                        {tokens.map((line, i) => (
                          <div key={i} {...getLineProps({ line })} className={styles.schemaEditorLine}>
                            {line.length === 1 && line[0].empty ? "\u00A0" : null}
                            {line.map((token, key) => (
                              <span key={key} {...getTokenProps({ token })} />
                            ))}
                          </div>
                        ))}
                      </pre>
                    )}
                  </Highlight>

                  <textarea
                    ref={textareaRef}
                    className={styles.schemaEditorTextarea}
                    data-testid="zod-schema-editor"
                    value={schemaCode}
                    onChange={(e) => {
                      setSchemaCode(e.target.value);
                      setSubmittedMsg(null);
                    }}
                    onKeyDown={handleKeyDown}
                    onScroll={syncScroll}
                    spellCheck={false}
                    autoCapitalize="off"
                    autoComplete="off"
                    autoCorrect="off"
                    wrap="off"
                    aria-label="Editable Zod schema"
                  />
                </div>
              </div>

              {compiled.syntaxError ? (
                <div className={styles.schemaErrPill}>
                  Schema syntax error (keeping last valid schema): {compiled.syntaxError}
                </div>
              ) : null}
            </div>

            <div className={styles.panelPane}>
              <div className={styles.paneLabelRow}>
                <span>Live Server Form</span>
                <span
                  className={validation.valid ? styles.statusOk : styles.statusError}
                  data-testid="changeset-status"
                >
                  {validation.valid ? "valid: true" : "valid: false"}
                </span>
              </div>

              <form onSubmit={handleSubmit} noValidate>
                <div className={styles.formField}>
                  <label className={styles.formLabel} htmlFor="zod-username">
                    username
                  </label>
                  <input
                    id="zod-username"
                    type="text"
                    className={styles.darkInput}
                    value={values.username}
                    onChange={(e) => {
                      setValues((v) => ({ ...v, username: e.target.value }));
                      setSubmittedMsg(null);
                    }}
                  />
                  {validation.errors.username ? (
                    <p className={styles.errorTag} data-testid="err-username">
                      {validation.errors.username}
                    </p>
                  ) : null}
                </div>

                <div className={styles.formField}>
                  <label className={styles.formLabel} htmlFor="zod-email">
                    email
                  </label>
                  <input
                    id="zod-email"
                    type="email"
                    className={styles.darkInput}
                    value={values.email}
                    onChange={(e) => {
                      setValues((v) => ({ ...v, email: e.target.value }));
                      setSubmittedMsg(null);
                    }}
                  />
                  {validation.errors.email ? (
                    <p className={styles.errorTag} data-testid="err-email">
                      {validation.errors.email}
                    </p>
                  ) : null}
                </div>

                <div className={styles.formField}>
                  <label className={styles.formLabel} htmlFor="zod-seats">
                    seats
                  </label>
                  <input
                    id="zod-seats"
                    type="number"
                    className={styles.darkInput}
                    value={values.seats}
                    onChange={(e) => {
                      setValues((v) => ({ ...v, seats: e.target.value }));
                      setSubmittedMsg(null);
                    }}
                  />
                  {validation.errors.seats ? (
                    <p className={styles.errorTag} data-testid="err-seats">
                      {validation.errors.seats}
                    </p>
                  ) : null}
                </div>

                <button
                  type="submit"
                  className={styles.primaryBtn}
                  disabled={!validation.valid}
                >
                  Create Workspace
                </button>

                {submittedMsg ? (
                  <p className={styles.submitConfirm}>{submittedMsg}</p>
                ) : null}
              </form>
            </div>
          </div>

          <CodeSnippet title="signupForm.ts" rightNote="one Zod schema" code={FORM_SNIPPET} />
        </div>
      </div>
    </section>
  );
}
