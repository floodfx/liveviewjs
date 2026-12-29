import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export interface CardProps extends HTMLAttributes {
  children?: JSXChild;
}

/**
 * Surface container composed with `CardHeader`, `CardTitle`, `CardDescription`,
 * `CardAction`, `CardContent`, and `CardFooter`.
 *
 * @example
 * ```tsx
 * <Card>
 *   <CardHeader>
 *     <CardTitle>Deployments</CardTitle>
 *     <CardDescription>Production edge status.</CardDescription>
 *   </CardHeader>
 *   <CardContent>All regions healthy.</CardContent>
 * </Card>
 * ```
 */
export function Card(props: CardProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="card"
      class={cn(
        "flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader(props: CardProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="card-header"
      class={cn(
        "@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-6 has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-6",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardTitle(props: CardProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="card-title"
      class={cn("leading-none font-semibold", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardDescription(props: CardProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="card-description"
      class={cn("text-sm text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardAction(props: CardProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="card-action"
      class={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardContent(props: CardProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div data-slot="card-content" class={cn("px-6", classAttr, className)} {...rest}>
      {children}
    </div>
  );
}

export function CardFooter(props: CardProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="card-footer"
      class={cn("flex items-center px-6 [.border-t]:pt-6", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}
