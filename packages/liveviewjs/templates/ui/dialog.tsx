import { JS } from "liveviewjs";
import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export function showDialog(id: string, js: JS = new JS()): JS {
  return js
    .pushFocus()
    .show({ to: `#${id}` })
    .show({
      to: `#${id}-backdrop`,
      transition: ["transition-opacity ease-out duration-200", "opacity-0", "opacity-100"],
    })
    .show({
      to: `#${id}-panel`,
      display: "grid",
      transition: [
        "transition-all ease-out duration-200",
        "opacity-0 scale-95",
        "opacity-100 scale-100",
      ],
    })
    .focusFirst({ to: `#${id}-panel` });
}

export function hideDialog(id: string, js: JS = new JS()): JS {
  return js
    .hide({
      to: `#${id}-backdrop`,
      transition: ["transition-opacity ease-in duration-150", "opacity-100", "opacity-0"],
    })
    .hide({
      to: `#${id}-panel`,
      transition: [
        "transition-all ease-in duration-150",
        "opacity-100 scale-100",
        "opacity-0 scale-95",
      ],
    })
    .hide({ to: `#${id}` })
    .popFocus();
}

export function DialogHeader(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="dialog-header"
      class={cn("flex flex-col gap-2 text-center sm:text-left", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function DialogFooter(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="dialog-footer"
      class={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function DialogTitle(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <h2
      data-slot="dialog-title"
      class={cn("text-lg leading-none font-semibold", classAttr, className)}
      {...rest}
    >
      {children}
    </h2>
  );
}

export function DialogDescription(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <p
      data-slot="dialog-description"
      class={cn("text-sm text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </p>
  );
}

export interface DialogProps {
  id: string;
  title?: string;
  description?: string;
  show?: boolean;
  showCloseButton?: boolean;
  onCancel?: JS;
  class?: string;
  children?: JSXChild;
  footer?: JSXChild;
}

/**
 * Accessible Dialog powered by LiveViewJS `JS` commands (zero roundtrip
 * open/close, focus push/pop, Escape key, and overlay click-away).
 *
 * @example
 * ```tsx
 * <Button phx-click={showDialog("confirm-dialog")}>Open</Button>
 * <Dialog
 *   id="confirm-dialog"
 *   title="Delete snapshot?"
 *   footer={<Button variant="outline" phx-click={hideDialog("confirm-dialog")}>Cancel</Button>}
 * >
 *   <p>This action cannot be undone.</p>
 * </Dialog>
 * ```
 */
export function Dialog(props: DialogProps) {
  const {
    id,
    title,
    description,
    show = false,
    showCloseButton = true,
    onCancel,
    class: classAttr,
    children,
    footer,
  } = props;
  const closeCmd = onCancel ?? hideDialog(id);

  return (
    <div
      id={id}
      data-slot="dialog"
      style={show ? undefined : "display: none"}
      phx-mounted={show ? showDialog(id) : undefined}
      phx-remove={hideDialog(id)}
    >
      <div
        id={`${id}-backdrop`}
        data-slot="dialog-overlay"
        aria-hidden="true"
        phx-click={closeCmd}
        class="fixed inset-0 z-50 bg-black/50"
      />
      <div
        id={`${id}-panel`}
        data-slot="dialog-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? `${id}-title` : undefined}
        aria-describedby={description ? `${id}-desc` : undefined}
        phx-window-keydown={closeCmd}
        phx-key="Escape"
        class={cn(
          "fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 text-foreground shadow-lg duration-200 outline-none sm:max-w-lg",
          classAttr
        )}
      >
        {title || description ? (
          <DialogHeader>
            {title ? <DialogTitle id={`${id}-title`}>{title}</DialogTitle> : null}
            {description ? (
              <DialogDescription id={`${id}-desc`}>{description}</DialogDescription>
            ) : null}
          </DialogHeader>
        ) : null}
        {children}
        {footer ? <DialogFooter>{footer}</DialogFooter> : null}
        {showCloseButton ? (
          <button
            type="button"
            data-slot="dialog-close"
            phx-click={closeCmd}
            class="absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 cursor-pointer"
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
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
            <span class="sr-only">Close</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

// Convenience aliases
export const Modal = Dialog;
export const showModal = showDialog;
export const hideModal = hideDialog;
export type ModalProps = DialogProps;
