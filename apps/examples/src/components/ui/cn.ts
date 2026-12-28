/**
 * Lightweight class-name joiner copied into your project by `npx liveviewjs add`.
 * Swap in `clsx` + `tailwind-merge` here anytime if you want conflict resolution.
 */
export type ClassValue = string | number | boolean | null | undefined | ClassValue[];

export function cn(...inputs: ClassValue[]): string {
  const out: string[] = [];
  for (const input of inputs) {
    if (!input || typeof input === "boolean") continue;
    if (Array.isArray(input)) {
      const nested = cn(...input);
      if (nested) out.push(nested);
    } else {
      const trimmed = String(input).trim();
      if (trimmed) out.push(trimmed);
    }
  }
  return out.join(" ");
}
