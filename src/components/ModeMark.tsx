import { cn } from "@/lib/utils";

/** In-app mark: gold MODE typography only. App-icon art (old or C-101112-c) is home screen / App Store only. */
export function ModeMark({
  className,
  size = 40,
  alt = "MODE",
}: {
  className?: string;
  size?: number;
  alt?: string;
}) {
  return (
    <span
      role="img"
      aria-label={alt}
      className={cn("inline-flex items-center justify-center font-serif text-[var(--accent-gold,#e1b05b)]", className)}
      style={{ height: size, fontSize: size * 0.32, letterSpacing: "0.28em", lineHeight: 1 }}
    >
      MODE
    </span>
  );
}
