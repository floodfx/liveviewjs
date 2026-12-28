import { JS } from "liveviewjs";
import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export interface AccordionProps extends HTMLAttributes {
  children?: JSXChild;
}

export function Accordion(props: AccordionProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div data-slot="accordion" class={cn("w-full", classAttr, className)} {...rest}>
      {children}
    </div>
  );
}

export interface AccordionItemProps {
  id: string;
  title: string;
  defaultOpen?: boolean;
  class?: string;
  children?: JSXChild;
}

/**
 * Collapsible Accordion with zero-roundtrip `JS.toggle` + chevron rotation.
 *
 * @example
 * ```tsx
 * <Accordion id="faq">
 *   <AccordionItem id="faq-1" title="Why copy components?" defaultOpen>
 *     You own the TSX and Tailwind classes directly.
 *   </AccordionItem>
 * </Accordion>
 * ```
 */
export function AccordionItem(props: AccordionItemProps) {
  const { id, title, defaultOpen = false, class: classAttr, children } = props;
  const contentId = `${id}-content`;
  const chevronId = `${id}-chevron`;

  const toggleCmd = new JS()
    .toggle({
      to: `#${contentId}`,
      in: ["transition-opacity ease-out duration-150", "opacity-0", "opacity-100"],
      out: ["transition-opacity ease-in duration-100", "opacity-100", "opacity-0"],
    })
    .toggleClass("rotate-180", { to: `#${chevronId}` });

  return (
    <div id={id} data-slot="accordion-item" class={cn("border-b last:border-b-0", classAttr)}>
      <h3 class="flex">
        <button
          type="button"
          data-slot="accordion-trigger"
          aria-controls={contentId}
          phx-click={toggleCmd}
          class="flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium text-foreground transition-all outline-none hover:underline focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 cursor-pointer"
        >
          <span>{title}</span>
          <svg
            id={chevronId}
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
            class={cn(
              "pointer-events-none size-4 shrink-0 translate-y-0.5 text-muted-foreground transition-transform duration-200",
              defaultOpen ? "rotate-180" : ""
            )}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </h3>
      <div
        id={contentId}
        data-slot="accordion-content"
        style={defaultOpen ? undefined : "display: none"}
        class="overflow-hidden text-sm"
      >
        <div class="pt-0 pb-4 text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}
