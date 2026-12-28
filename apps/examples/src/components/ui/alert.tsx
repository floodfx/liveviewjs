import { JS } from "liveviewjs";
import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export type AlertVariant = "default" | "destructive";

export interface AlertProps extends HTMLAttributes {
  variant?: AlertVariant;
  children?: JSXChild;
}

const BASE_CLASSES =
  "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current";

const VARIANT_CLASSES: Record<AlertVariant, string> = {
  default: "bg-card text-card-foreground",
  destructive:
    "bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 [&>svg]:text-current",
};

export function alertVariants(options?: { variant?: AlertVariant; className?: string }): string {
  const variant = options?.variant ?? "default";
  return cn(BASE_CLASSES, VARIANT_CLASSES[variant], options?.className);
}

/**
 * Callout banner supporting `default` and `destructive` variants.
 *
 * @example
 * ```tsx
 * <Alert>
 *   <AlertTitle>Heads up</AlertTitle>
 *   <AlertDescription><p>Tokens live in theme.css.</p></AlertDescription>
 * </Alert>
 * ```
 */
export function Alert(props: AlertProps) {
  const { variant = "default", class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="alert"
      role="alert"
      class={cn(alertVariants({ variant }), classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function AlertTitle(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="alert-title"
      class={cn("col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function AlertDescription(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="alert-description"
      class={cn(
        "col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground [&_p]:leading-relaxed",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface FlashGroupProps {
  flash?: Record<string, string | undefined>;
  clearEvent?: string;
  class?: string;
}

/**
 * Dismissible FlashGroup built on Alert with instant `JS.hide` dismissal
 * and server `lv:clear-flash` (or custom `clearEvent`).
 *
 * @example
 * ```tsx
 * <FlashGroup flash={ctx.flash} />
 * <FlashGroup flash={ctx.flash} clearEvent="clear-flash" />
 * ```
 */
export function FlashGroup(props: FlashGroupProps) {
  const { flash = {}, clearEvent = "lv:clear-flash", class: classAttr } = props;
  const entries = (["info", "error"] as const)
    .map((key) => ({ key, message: flash[key] }))
    .filter((entry): entry is { key: "info" | "error"; message: string } => Boolean(entry.message));

  if (entries.length === 0) {
    return <div id="flash-group" aria-live="polite" class={classAttr} />;
  }

  return (
    <div id="flash-group" aria-live="polite" class={cn("flex flex-col gap-2", classAttr)}>
      {entries.map(({ key, message }) => {
        const flashId = `flash-${key}`;
        return (
          <Alert
            key={key}
            id={flashId}
            variant={key === "error" ? "destructive" : "default"}
            class="pr-10"
          >
            <AlertTitle>{key === "error" ? "Error" : "Notice"}</AlertTitle>
            <AlertDescription>{message}</AlertDescription>
            <button
              type="button"
              data-slot="alert-dismiss"
              aria-label={`Dismiss ${key} message`}
              phx-click={new JS().push(clearEvent, { value: { key } }).hide({ to: `#${flashId}` })}
              class="absolute top-3 right-3 rounded-xs p-0.5 text-muted-foreground opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden cursor-pointer"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="size-4"
                aria-hidden="true"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </Alert>
        );
      })}
    </div>
  );
}
