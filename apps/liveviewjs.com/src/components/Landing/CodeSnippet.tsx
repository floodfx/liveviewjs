import React from "react";
import { Highlight, type Language, type PrismTheme } from "prism-react-renderer";
import prismEditorialTheme from "@site/src/prismEditorialTheme";
import styles from "../../pages/index.module.css";

export interface LineHighlightSpec {
  tone: "teal" | "rose";
  note?: string;
}

interface CodeSnippetProps {
  title: string;
  code: string;
  language?: Language;
  rightNote?: string;
  showLineNumbers?: boolean;
  highlightLines?: Record<number, LineHighlightSpec>;
}

const THEME = prismEditorialTheme as PrismTheme;

export default function CodeSnippet({
  title,
  code,
  language = "tsx",
  rightNote,
  showLineNumbers = false,
  highlightLines,
}: CodeSnippetProps): JSX.Element {
  return (
    <div className={styles.snippetWrap}>
      <div className={styles.snippetHeader}>
        <span>{title}</span>
        {rightNote ? <span>{rightNote}</span> : null}
      </div>
      <Highlight theme={THEME} code={code.trim()} language={language}>
        {({ className, style, tokens, getLineProps, getTokenProps }) => (
          <pre
            className={`${className} ${styles.snippetPre}`}
            style={{ ...style, backgroundColor: "transparent" }}
          >
            {tokens.map((line, i) => {
              const lineNum = i + 1;
              const hl = highlightLines?.[lineNum];
              const lineProps = getLineProps({ line });
              const hlClass = hl
                ? hl.tone === "rose"
                  ? styles.snippetLineRose
                  : styles.snippetLineTeal
                : "";
              return (
                <div
                  key={i}
                  {...lineProps}
                  className={`${lineProps.className ?? ""} ${styles.snippetLine} ${hlClass}`.trim()}
                  data-line={lineNum}
                  data-highlight={hl ? hl.tone : undefined}
                >
                  {showLineNumbers ? (
                    <span className={styles.snippetLineNum} aria-hidden="true">
                      {lineNum}
                    </span>
                  ) : null}
                  <span className={styles.snippetLineCode}>
                    {line.map((token, key) => (
                      <span key={key} {...getTokenProps({ token })} />
                    ))}
                    {hl?.note ? (
                      <span
                        className={
                          hl.tone === "rose" ? styles.snippetNoteRose : styles.snippetNoteTeal
                        }
                      >
                        {hl.note}
                      </span>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </pre>
        )}
      </Highlight>
    </div>
  );
}
