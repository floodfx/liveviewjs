import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export interface CodeBlockHeaderProps extends HTMLAttributes {
  children?: JSXChild;
}

export function CodeBlockHeader(props: CodeBlockHeaderProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="code-block-header"
      class={cn(
        "flex items-center justify-between gap-2 border-b border-border/60 px-3 py-1.5 font-mono text-[11px] text-muted-foreground",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface CodeBlockContentProps extends Omit<HTMLAttributes, "wrap"> {
  size?: "sm" | "default";
  variant?: "default" | "dark";
  wrap?: boolean;
  maxHeightClass?: string;
  children?: JSXChild;
}

export function CodeBlockContent(props: CodeBlockContentProps) {
  const {
    size = "default",
    variant = "default",
    wrap = false,
    maxHeightClass = "max-h-64",
    class: classAttr,
    className,
    children,
    ...rest
  } = props;

  return (
    <pre
      data-slot="code-block-content"
      class={cn(
        "m-0 min-w-0 overflow-y-auto font-mono leading-relaxed",
        maxHeightClass,
        size === "sm" ? "px-3 py-2 text-[11px]" : "px-3.5 py-2.5 text-xs",
        wrap ? "whitespace-pre-wrap break-words overflow-x-hidden" : "overflow-x-auto whitespace-pre",
        variant === "dark" ? "bg-[#0d1117] text-slate-100" : "bg-muted/40 text-foreground",
        classAttr,
        className
      )}
      {...rest}
    >
      <code>{children}</code>
    </pre>
  );
}

export interface CodeBlockProps {
  title?: string;
  language?: string;
  size?: "sm" | "default";
  variant?: "default" | "dark";
  wrap?: boolean;
  maxHeightClass?: string;
  class?: string;
  children?: JSXChild;
}

/**
 * Compact, mobile-safe code and tool output container for commands, SQL,
 * JSON arguments, and terminal output inside `Trace` or `Tool` rows.
 *
 * @example
 * ```tsx
 * <CodeBlock language="sql" size="sm" variant="dark" wrap>
 *   {"SELECT * FROM orders LIMIT 5;"}
 * </CodeBlock>
 * ```
 */
export function CodeBlock(props: CodeBlockProps) {
  const {
    title,
    language,
    size = "default",
    variant = "default",
    wrap = false,
    maxHeightClass = "max-h-64",
    class: classAttr,
    children,
  } = props;

  const isDark = variant === "dark";

  return (
    <div
      data-slot="code-block"
      data-variant={variant}
      class={cn(
        "min-w-0 max-w-full overflow-hidden rounded-lg border",
        isDark ? "border-slate-800 bg-[#0d1117]" : "border-border bg-muted/30",
        classAttr
      )}
    >
      {title || language ? (
        <CodeBlockHeader
          class={isDark ? "border-slate-800 bg-[#161b22] text-slate-400" : "bg-muted/60"}
        >
          <span class="min-w-0 truncate">{title ?? language}</span>
          {title && language ? <span class="shrink-0 uppercase opacity-75">{language}</span> : null}
        </CodeBlockHeader>
      ) : null}
      <CodeBlockContent size={size} variant={variant} wrap={wrap} maxHeightClass={maxHeightClass}>
        {children}
      </CodeBlockContent>
    </div>
  );
}
