import React, { useMemo, useRef } from "react";
import { Highlight, themes } from "prism-react-renderer";
import styles from "../../pages/playground.module.css";

export interface CodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  onRun?: () => void;
  errorLine?: number;
  ariaLabel?: string;
}

const EDITOR_THEME = {
  ...themes.nightOwl,
  plain: {
    ...themes.nightOwl.plain,
    backgroundColor: "transparent",
    color: "#e2e8f0",
  },
};

export default function CodeEditor({
  value,
  onChange,
  onRun,
  errorLine,
  ariaLabel = "LiveViewJS TSX code editor",
}: CodeEditorProps): JSX.Element {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const lineCount = useMemo(() => value.split("\n").length, [value]);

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
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      onRun?.();
      return;
    }

    const textarea = event.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    if (event.key === "Tab") {
      event.preventDefault();
      if (event.shiftKey) {
        const lineStart = value.lastIndexOf("\n", start - 1) + 1;
        if (value.slice(lineStart, lineStart + 2) === "  ") {
          const next = value.slice(0, lineStart) + value.slice(lineStart + 2);
          onChange(next);
          requestAnimationFrame(() => {
            if (!textareaRef.current) return;
            const delta = start - lineStart >= 2 ? 2 : start - lineStart;
            textareaRef.current.selectionStart = Math.max(lineStart, start - delta);
            textareaRef.current.selectionEnd = Math.max(lineStart, end - 2);
          });
        }
        return;
      }

      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        if (!textareaRef.current) return;
        textareaRef.current.selectionStart = start + 2;
        textareaRef.current.selectionEnd = start + 2;
      });
      return;
    }

    if (event.key === "Enter") {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const currentLine = value.slice(lineStart, start);
      const indentMatch = currentLine.match(/^[ ]*/);
      const baseIndent = indentMatch ? indentMatch[0] : "";
      const trimmed = currentLine.trimEnd();
      const extraIndent = trimmed.endsWith("{") || trimmed.endsWith("(") ? "  " : "";
      if (baseIndent.length > 0 || extraIndent.length > 0) {
        event.preventDefault();
        const insertion = `\n${baseIndent}${extraIndent}`;
        const next = `${value.slice(0, start)}${insertion}${value.slice(end)}`;
        onChange(next);
        const nextPos = start + insertion.length;
        requestAnimationFrame(() => {
          if (!textareaRef.current) return;
          textareaRef.current.selectionStart = nextPos;
          textareaRef.current.selectionEnd = nextPos;
        });
      }
    }
  };

  return (
    <div className={styles.editorSurface}>
      <div ref={gutterRef} className={styles.editorGutter} aria-hidden="true">
        {Array.from({ length: lineCount }, (_, idx) => {
          const lineNum = idx + 1;
          const isError = errorLine === lineNum;
          return (
            <div
              key={lineNum}
              className={isError ? `${styles.gutterLine} ${styles.gutterLineError}` : styles.gutterLine}
            >
              {lineNum}
            </div>
          );
        })}
      </div>

      <div className={styles.editorInputWrap}>
        <Highlight theme={EDITOR_THEME} code={value} language="tsx">
          {({ tokens, getLineProps, getTokenProps }) => (
            <pre ref={highlightRef} className={styles.editorHighlight} aria-hidden="true">
              {tokens.map((line, i) => {
                const lineNum = i + 1;
                const lineProps = getLineProps({ line });
                const isError = errorLine === lineNum;
                return (
                  <div
                    key={i}
                    {...lineProps}
                    className={
                      isError
                        ? `${styles.highlightLine} ${styles.highlightLineError}`
                        : styles.highlightLine
                    }
                  >
                    {line.length === 1 && line[0].empty ? "\u00A0" : null}
                    {line.map((token, key) => (
                      <span key={key} {...getTokenProps({ token })} />
                    ))}
                  </div>
                );
              })}
            </pre>
          )}
        </Highlight>

        <textarea
          ref={textareaRef}
          id="playground-code-editor"
          aria-label={ariaLabel}
          className={styles.editorTextarea}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onScroll={syncScroll}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          wrap="off"
        />
      </div>
    </div>
  );
}
