import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export interface TableElementProps extends HTMLAttributes {
  children?: JSXChild;
}

/**
 * Horizontally scrollable Table wrapper compatible with keyed LiveView diffs.
 *
 * @example
 * ```tsx
 * <Table>
 *   <TableHeader>
 *     <TableRow><TableHead>Name</TableHead><TableHead>Role</TableHead></TableRow>
 *   </TableHeader>
 *   <TableBody>
 *     {ctx.members.map((m) => (
 *       <TableRow key={m.id}><TableCell>{m.name}</TableCell><TableCell>{m.role}</TableCell></TableRow>
 *     ))}
 *   </TableBody>
 * </Table>
 * ```
 */
export function Table(props: TableElementProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div data-slot="table-container" class="relative w-full min-w-0 overflow-x-auto">
      <table
        data-slot="table"
        class={cn("w-full caption-bottom text-sm", classAttr, className)}
        {...rest}
      >
        {children}
      </table>
    </div>
  );
}

export function TableHeader(props: TableElementProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <thead data-slot="table-header" class={cn("[&_tr]:border-b", classAttr, className)} {...rest}>
      {children}
    </thead>
  );
}

export function TableBody(props: TableElementProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <tbody
      data-slot="table-body"
      class={cn("[&_tr:last-child]:border-0", classAttr, className)}
      {...rest}
    >
      {children}
    </tbody>
  );
}

export function TableFooter(props: TableElementProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <tfoot
      data-slot="table-footer"
      class={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", classAttr, className)}
      {...rest}
    >
      {children}
    </tfoot>
  );
}

export function TableRow(props: TableElementProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <tr
      data-slot="table-row"
      class={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </tr>
  );
}

export function TableHead(props: TableElementProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <th
      data-slot="table-head"
      class={cn(
        "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </th>
  );
}

export function TableCell(props: TableElementProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <td
      data-slot="table-cell"
      class={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </td>
  );
}

export function TableCaption(props: TableElementProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <caption
      data-slot="table-caption"
      class={cn("mt-4 text-sm text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </caption>
  );
}
