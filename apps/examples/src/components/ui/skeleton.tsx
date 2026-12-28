import type { HTMLAttributes } from "liveviewjs";
import { cn } from "./cn";

export interface SkeletonProps extends HTMLAttributes {}

export function Skeleton(props: SkeletonProps) {
  const { class: classAttr, className, ...rest } = props;
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      class={cn("animate-pulse rounded-md bg-accent", classAttr, className)}
      {...rest}
    />
  );
}
