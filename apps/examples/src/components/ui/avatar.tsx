import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export type AvatarSize = "default" | "sm" | "lg";

export interface AvatarProps extends HTMLAttributes {
  src?: string;
  alt?: string;
  fallback?: string;
  size?: AvatarSize;
  children?: JSXChild;
}

function deriveInitials(alt: string): string {
  const words = alt.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export function AvatarImage(props: HTMLAttributes & { src: string; alt: string }) {
  const { src, alt, class: classAttr, className, ...rest } = props;
  return (
    <img
      data-slot="avatar-image"
      src={src}
      alt={alt}
      class={cn("aspect-square size-full object-cover", classAttr, className)}
      {...rest}
    />
  );
}

export function AvatarFallback(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <span
      data-slot="avatar-fallback"
      class={cn(
        "flex size-full items-center justify-center rounded-full bg-muted text-sm text-muted-foreground group-data-[size=sm]/avatar:text-xs",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </span>
  );
}

/**
 * Circular avatar supporting image `src`, automatic initials fallback, or custom children.
 *
 * @example
 * ```tsx
 * <Avatar src="/avatars/ada.jpg" alt="Ada Lovelace" size="default" />
 * <Avatar alt="Barbara Liskov" fallback="BL" size="lg" />
 * ```
 */
export function Avatar(props: AvatarProps) {
  const {
    src,
    alt = "",
    fallback,
    size = "default",
    class: classAttr,
    className,
    children,
    ...rest
  } = props;

  return (
    <span
      data-slot="avatar"
      data-size={size}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      class={cn(
        "group/avatar relative flex size-8 shrink-0 overflow-hidden rounded-full select-none data-[size=lg]:size-10 data-[size=sm]:size-6",
        classAttr,
        className
      )}
      {...rest}
    >
      {children ? (
        children
      ) : src ? (
        <AvatarImage src={src} alt={alt} />
      ) : (
        <AvatarFallback>{fallback ?? deriveInitials(alt)}</AvatarFallback>
      )}
    </span>
  );
}
