import { cn } from "@/lib/utils";

export function ModeWordmark({
  size = "md",
  className,
  sheen = true,
}: {
  size?: "sm" | "md" | "lg" | "hero";
  className?: string;
  sheen?: boolean;
}) {
  const scale = {
    sm: "text-[15px] tracking-[0.42em]",
    md: "text-[22px] tracking-[0.38em]",
    lg: "text-[34px] tracking-[0.34em]",
    hero: "text-[48px] tracking-[0.32em] sm:text-[56px]",
  }[size];

  return (
    <span
      className={cn(
        "mode-wordmark relative inline-flex items-baseline select-none",
        scale,
        sheen && "mode-sheen",
        className,
      )}
      aria-label="MODE"
    >
      <span className="mode-letter mode-m">M</span>
      <span className="mode-letter mode-o">O</span>
      <span className="mode-letter mode-d">D</span>
      <span className="mode-letter mode-e">E</span>
    </span>
  );
}
