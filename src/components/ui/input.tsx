import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Input({
  className,
  ...props
}: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-12 w-full rounded-2xl border border-[var(--line)] bg-[var(--glass)] px-4 text-[15px] text-[var(--text)] placeholder:text-[var(--text-muted)] outline-none backdrop-blur-xl transition focus:border-[var(--accent-teal)]/50 focus:ring-2 focus:ring-[var(--accent-teal)]/20",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-28 w-full rounded-2xl border border-[var(--line)] bg-[var(--glass)] px-4 py-3 text-[15px] text-[var(--text)] placeholder:text-[var(--text-muted)] outline-none backdrop-blur-xl transition focus:border-[var(--accent-teal)]/50 focus:ring-2 focus:ring-[var(--accent-teal)]/20",
        className,
      )}
      {...props}
    />
  );
}
